// Delve - monsters as 3D models.
// Each monster is a small rig of rounded solids (ellipsoids, capsules, boxes), posed every frame from what it is
// doing (walking, winding up, striking, dying) and ray-traced pixel by pixel into the dungeon frame against the
// depth buffer. Light comes from the player's torch. Parts get a dark outline and crease lines where they overlap;
// some parts are see-through (slime jelly, wraith ice) and some glow (eyes, embers, spore spots).
// Model space: x = the monster's right, y = forward (the way it faces), z = up; feet at z = 0, about 1 tall.
// The dungeon scales a model by the monster's height (e.d.h), so sizes and bosses come for free.
const Models = (() => {
  const { sin, cos, abs, min, max, sqrt, PI } = Math;
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const nrm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const ease = k => k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k);
  const rX = (v, a) => { const c = cos(a), s = sin(a); return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c]; };
  const rY = (v, a) => { const c = cos(a), s = sin(a); return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c]; };
  const rZ = (v, a) => { const c = cos(a), s = sin(a); return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]]; };
  const I3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  // yaw turns about z (x toward y), pitch about x (positive tips the top backward), roll about y (top toward +x)
  const eul = (yaw, pitch, roll) => I3.map(v => rZ(rX(rY(v, roll || 0), pitch || 0), yaw || 0));
  // axes whose y runs along d
  function along(d, hint) {
    const y = nrm(d); let h = hint || [0, 0, 1];
    if (abs(dot(y, h)) > 0.95) h = abs(y[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const x = nrm(cross(y, h)); return [x, y, cross(x, y)];
  }

  // ---------- primitives (model space) ----------
  // o: { rot:[yaw,pitch,roll] or ax:[x,y,z axes], e: glows, gl: gloss, gs: see-through (alpha), pat: q => colour | brightness | null }
  const opt = (o, p) => { o = o || {}; p.e = o.e || 0; p.gl = o.gl || 0; p.gs = o.gs || 0; p.pat = o.pat || null; return p; };
  const axOf = o => o && o.ax ? o.ax : o && o.rot ? eul(o.rot[0], o.rot[1], o.rot[2]) : I3;
  const E = (c, r, col, o) => opt(o, { k: 0, c, r, ax: axOf(o), col });
  const C = (a, b, r, col, o) => opt(o, { k: 1, a, b, r, col });
  const B = (c, r, col, o) => opt(o, { k: 2, c, r, ax: axOf(o), col });
  const Seg = (a, b, w, col, o) => { const d = sub(b, a); return E(mix(a, b, 0.5), [w, Math.hypot(d[0], d[1], d[2]) / 2, (o && o.wz) || w], col, Object.assign({}, o, { ax: along(d, o && o.hint) })); };
  const chain = (pts, r0, r1, col, o) => pts.slice(1).map((p, i) => C(pts[i], p, r0 + (r1 - r0) * i / max(1, pts.length - 2), col, o));
  function turn(ps, piv, yaw, pitch, roll) {
    const R = eul(yaw, pitch, roll), ap = v => [R[0][0] * v[0] + R[1][0] * v[1] + R[2][0] * v[2], R[0][1] * v[0] + R[1][1] * v[1] + R[2][1] * v[2], R[0][2] * v[0] + R[1][2] * v[1] + R[2][2] * v[2]];
    const tp = p => add(piv, ap(sub(p, piv)));
    for (const p of ps) { if (p.k === 1) { p.a = tp(p.a); p.b = tp(p.b); } else { p.c = tp(p.c); p.ax = p.ax.map(ap); } }
    return ps;
  }
  const shift = (ps, d) => { for (const p of ps) if (p.k === 1) { p.a = add(p.a, d); p.b = add(p.b, d); } else p.c = add(p.c, d); return ps; };
  // a two-bone leg swinging in the y-z plane: swing = thigh angle forward from straight down, bend = knee bend
  function leg(hip, swing, l1, l2, bend) {
    const k = [hip[0], hip[1] + sin(swing) * l1, hip[2] - cos(swing) * l1], a = swing - bend;
    return [k, [k[0], k[1] + sin(a) * l2, k[2] - cos(a) * l2]];
  }
  // blend three poses (rest, wound up, struck) by the attack weights
  const blend = (st, a, b, c) => { const wi = st.wind, wh = st.hit, w0 = max(0, 1 - wi - wh), s = w0 + wi + wh || 1; return [0, 1, 2].map(i => (a[i] * w0 + b[i] * wi + c[i] * wh) / s); };

  // ---------- surface patterns (q = point in the part's own unit coordinates) ----------
  const nz = q => sin(q[0] * 13.1 + q[1] * 5.3) * sin(q[1] * 11.7 + q[2] * 7.9) * sin(q[2] * 9.3 + q[0] * 6.1);
  const mottle = a => q => 1 + nz(q) * a;
  const DARKP = [10, 8, 10];
  const eyeP = iris => q => q[1] > 0.9 ? DARKP : q[1] > 0.68 ? iris : null;
  const skullP = q => {
    if (q[1] > 0.4 && abs(abs(q[0]) - 0.38) < 0.2 && q[2] > -0.05 && q[2] < 0.42) return DARKP;
    if (q[1] > 0.7 && abs(q[0]) < 0.09 && q[2] < -0.08 && q[2] > -0.3) return DARKP;
    if (q[1] > 0.3 && q[2] < -0.5) return ((q[0] * 9 + 9) | 0) % 2 ? [240, 236, 214] : DARKP;
    return null;
  };
  const rustP = (rust, a) => q => nz(mul(q, 1.6)) > 0.3 ? rust : 1 + nz(q) * a;
  const SPOTS = []; for (let i = 0; i < 15; i++) { const z = 0.18 + 0.8 * i / 14, r = sqrt(1 - z * z), a = i * 2.4; SPOTS.push([r * cos(a), r * sin(a), z]); }
  const spotP = (glow, rim) => q => { let b = -1; for (const s of SPOTS) { const d = dot(q, s); if (d > b) b = d; } return b > 0.988 ? glow : b > 0.978 ? rim : 1 + nz(q) * 0.12; };
  const gillP = q => { const a = Math.atan2(q[1], q[0]); return (((a * 11 / PI) % 1) + 1) % 1 < 0.45 ? 0.55 : 1; };
  const magmaP = (hot) => q => {
    const v = sin(q[0] * 7 + sin(q[2] * 6) * 2) + sin(q[2] * 6.5 + q[1] * 5 + cos(q[0] * 4));
    return abs(v) < hot ? [255, 120 + 100 * (1 - abs(v) / hot), 40, 1] : 1 + nz(q) * 0.18;
  };
  const ringP = (n, a) => q => ((q[0] * n) | 0) % 2 ? 1 - a : 1;

  // ---------- colours ----------
  const BONE = [228, 218, 192], TOOTH = [242, 236, 212], VOID = [8, 8, 12], IRON = [92, 96, 106], RUST = [138, 74, 42], STEEL = [168, 170, 176], WOOD = [104, 70, 42], CLOTH = [124, 34, 38];
  const JEL = [104, 214, 100], CORE = [36, 92, 42], EYEW = [238, 240, 228], IRIS_S = [214, 200, 40], BUB = [190, 250, 170], MAW = [70, 12, 24], TONGUE = [206, 76, 96];
  const FUR = [100, 84, 80], FURL = [150, 126, 116], PLATE = [178, 168, 146], PINK = [204, 132, 138], REDG = [255, 64, 40, 1];
  const BATF = [72, 58, 90], MEMB = [84, 50, 82], EARI = [150, 96, 120];
  const SKIN = [116, 140, 110], SKIN2 = [92, 114, 90], KELP = [44, 86, 52], BARN = [214, 208, 184];
  const STALK = [230, 220, 196], CAPC = [148, 36, 74], GILL = [176, 130, 118], SKIRT = [216, 206, 182], SPORE = [120, 250, 220];
  const COAL = [54, 46, 46], FIRE = [255, 150, 40];
  const ICE = [176, 216, 246], HOOD = [92, 120, 168], ARMI = [150, 184, 222], SHARD = [214, 242, 255];
  const GOLD = [232, 182, 50];

  // ---------- the monsters ----------
  // Mire Slug: a lump of clear green jelly with a dark nucleus, half-digested bones and one floating eye inside.
  // Winds up by swelling tall, then lunges and splits open into a ring of fangs.
  function slug(st) {
    const P = [], t = st.t, W = st.wind, Hh = st.hit, m = max(W, Hh);
    if (st.dead) {
      const k = ease(st.dead);
      P.push(E([0, 0, 0.28 - 0.2 * k], [0.62 + 0.32 * k, 0.62 + 0.32 * k, 0.3 - 0.22 * k], JEL, { gs: 0.55, gl: 1 }));
      P.push(E([0.06, 0.12, 0.2 - 0.12 * k], [0.13, 0.13, 0.13], EYEW, { pat: eyeP(IRIS_S), gl: 1 }));
      P.push(E([-0.22, -0.1, 0.18 - 0.1 * k], [0.12, 0.13, 0.11], BONE, { rot: [1.1, 0.3, 0], pat: skullP }));
      return { p: P, head: P[0], hr: 0.2, fr: 0.95, own: 1 };
    }
    const wob = sin(st.ph * 2) * 0.07 * st.mv + sin(t * 3 + st.seed * 9) * 0.03;
    const rz = 0.42 * (1 + 0.32 * W - 0.18 * Hh) * (1 - wob), rx = 0.6 * (1 - 0.12 * W + 0.06 * Hh) * (1 + wob), ry = rx * (1 + 0.3 * Hh);
    const cy = -0.08 * W + 0.22 * Hh, cz = rz;
    const body = E([0, cy, cz], [rx, ry, rz], JEL, { gs: 0.5, gl: 1 });
    P.push(body);
    P.push(E([sin(t * 2.1 + st.seed) * 0.05, cy - 0.06 - 0.06 * W, cz * 2 - 0.1 + 0.05 * W], [0.17, 0.17, 0.2], JEL, { gs: 0.5, gl: 1 }));
    P.push(E([0, cy - 0.08, cz * 0.8], [0.19, 0.19, 0.17], CORE, { pat: mottle(0.3) }));
    P.push(E([0.24, cy - 0.16, cz * 0.62], [0.12, 0.13, 0.11], BONE, { rot: [1.1, 0.3, 0], pat: skullP }));
    P.push(C([-0.34, cy - 0.12, cz * 0.5], [-0.14, cy + 0.06, cz * 0.38], 0.028, BONE));
    for (let i = 0; i < 5; i++) {
      const k = (t * 0.22 + i * 0.23 + st.seed) % 1, a = i * 2.4 + st.seed * 6, r = 0.028 + 0.008 * i;
      P.push(E([cos(a) * 0.32 * (1 - k * 0.6), cy + sin(a) * 0.28 * (1 - k * 0.6), 0.06 + k * cz * 1.6], [r, r, r], BUB, { gl: 1 }));
    }
    P.push(E([0, cy + ry * 0.5, cz * 1.12 + sin(t * 2.4 + st.seed) * 0.02], [0.15, 0.15, 0.15], EYEW, { pat: eyeP(IRIS_S), gl: 1 }));
    if (m > 0.04) {
      const my = cy + ry * 0.9, mz = cz * 0.78, mw = 0.25 * m + 0.03, mh = 0.16 * m + 0.02;
      P.push(E([0, my, mz], [mw, 0.08, mh], MAW));
      P.push(E([0, my + 0.02, mz - mh * 0.55], [mw * 0.6, 0.06, mh * 0.35], TONGUE, { gl: 0.6 }));
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * PI * 2, dir = [-cos(a), 0, -sin(a)], base = [cos(a) * mw * 0.95, my + 0.05, mz + sin(a) * mh * 0.95];
        P.push(B(add(base, mul(dir, 0.025 * m)), [0.016, 0.035 * m + 0.008, 0.012], TOOTH, { ax: along(dir, [0, 1, 0]) }));
      }
    }
    return { p: P, head: body, hr: rz, fr: rx * 1.15 };
  }

  // Bone Rattler: a hunched, long-armed skeleton in a rusted horned helm, a strip of red cloth at the hips,
  // dragging a notched iron cleaver. Pin-point teal eyes.
  function skeleton(st) {
    const P = [], ph = st.ph, mv = st.mv, W = st.wind, Hh = st.hit;
    const bob = abs(sin(ph)) * 0.025 * mv + sin(st.t * 2) * 0.005;
    for (const sd of [-1, 1]) {
      const p2 = ph + (sd > 0 ? PI : 0), hip = [sd * 0.075, 0, 0.47 + bob];
      const [k, f] = leg(hip, sin(p2) * 0.5 * mv - 0.05 + Hh * (sd > 0 ? -0.25 : 0.35), 0.22, 0.23, 0.15 + max(0, cos(p2)) * 0.5 * mv);
      P.push(C(hip, k, 0.024, BONE), C(k, f, 0.021, BONE), E(k, [0.032, 0.03, 0.03], BONE), B([f[0], f[1] + 0.04, f[2] + 0.016], [0.034, 0.065, 0.016], BONE));
    }
    P.push(E([0, 0, 0.48 + bob], [0.12, 0.08, 0.06], BONE));
    P.push(B([0, 0.075, 0.41 + bob], [0.05, 0.008, 0.07], CLOTH, { rot: [0, 0.15 * sin(ph) * mv, 0], pat: mottle(0.25) }));
    P.push(B([0.03, -0.075, 0.4 + bob], [0.055, 0.008, 0.08], CLOTH, { rot: [0, -0.1, 0.1], pat: mottle(0.25) }));
    const U = [];
    for (let z = 0.52; z < 0.79; z += 0.054) U.push(E([0, -0.03, z + bob], [0.028, 0.026, 0.021], BONE));
    [[0.6, 0.11], [0.655, 0.13], [0.71, 0.135], [0.765, 0.12]].forEach(([z, w]) => {
      for (const sd of [-1, 1]) U.push(...chain([[0, -0.035, z + bob], [sd * w, 0.025, z - 0.012 + bob], [sd * 0.045, 0.1, z - 0.04 + bob]], 0.015, 0.013, BONE));
    });
    U.push(C([0, 0.1, 0.6 + bob], [0, 0.1, 0.74 + bob], 0.018, BONE), C([-0.16, -0.01, 0.8 + bob], [0.16, -0.01, 0.8 + bob], 0.02, BONE), C([0, -0.02, 0.8 + bob], [0, 0.03, 0.86 + bob], 0.022, BONE));
    const sk = E([0, 0.06, 0.905 + bob], [0.08, 0.095, 0.085], BONE, { pat: mottle(0.08) });
    U.push(sk, E([0, 0.1, 0.835 + bob - 0.035 * W], [0.058, 0.055, 0.024], BONE, { rot: [0, 0.35 * W, 0] }));
    U.push(B([0, 0.142, 0.853 + bob], [0.04, 0.006, 0.009], TOOTH));
    for (const sd of [-1, 1]) U.push(E([sd * 0.034, 0.134, 0.905 + bob], [0.024, 0.016, 0.022], VOID), E([sd * 0.034, 0.142, 0.905 + bob], [0.011, 0.008, 0.011], [130, 255, 230], { e: 1 }));
    U.push(E([0, 0.05, 0.94 + bob], [0.092, 0.106, 0.068], IRON, { pat: rustP(RUST, 0.1), gl: 0.5 }), E([0, 0.05, 0.905 + bob], [0.096, 0.11, 0.016], [70, 72, 80], { gl: 0.4 }), B([0, 0.155, 0.9 + bob], [0.008, 0.008, 0.035], IRON));
    for (const sd of [-1, 1]) U.push(...chain([[sd * 0.08, 0.04, 0.95 + bob], [sd * 0.14, 0.02, 0.99 + bob], [sd * 0.17, -0.02, 1.05 + bob], [sd * 0.16, -0.07, 1.1 + bob]], 0.022, 0.012, [196, 186, 160]));
    // arms: the left swings with the stride, the right carries the cleaver through the chop
    const shL = [-0.16, 0, 0.78 + bob], shR = [0.16, 0, 0.78 + bob], sw = sin(ph) * 0.06 * mv;
    const eL = add(shL, [-0.03, 0.06 - sw, -0.17]), hL = add(eL, [0.01, 0.1, -0.13]);
    const eR = add(shR, blend(st, [0.03, 0.05 + sw, -0.17], [0.05, -0.06, 0.12], [-0.02, 0.17, -0.02]));
    const hR = add(eR, blend(st, [0, 0.12, -0.12], [-0.02, -0.06, 0.15], [-0.04, 0.17, -0.1]));
    U.push(C(shL, eL, 0.022, BONE), C(eL, hL, 0.02, BONE), E(hL, [0.03, 0.035, 0.03], BONE), C(shR, eR, 0.022, BONE), C(eR, hR, 0.02, BONE), E(hR, [0.03, 0.035, 0.03], BONE));
    const fd = nrm(sub(hR, eR)), ax = along(fd, [0, 1, 0]);
    U.push(C(add(hR, mul(fd, -0.03)), add(hR, mul(fd, 0.09)), 0.013, WOOD));
    U.push(B(add(add(hR, mul(fd, 0.2)), mul(ax[0], 0.025)), [0.06, 0.13, 0.01], STEEL, { ax, gl: 0.7, pat: q => q[0] > 0.75 && sin(q[1] * 9) > 0.7 ? DARKP : nz(mul(q, 0.9)) > 0.5 ? RUST : 1 + q[0] * 0.12 }));
    turn(U, [0, -0.02, 0.5 + bob], 0, -(0.28 + 0.14 * W - 0.12 * Hh), 0);
    P.push(...U);
    return { p: P, head: sk, hr: 0.09, fr: 0.3 };
  }

  // Gnawer: a bristling plague rat with bony plates down its spine, long yellow incisors and a ringed tail.
  // Rears up on its haunches, then lunges.
  function rat(st) {
    const P = [], ph = st.ph * 1.3, mv = st.mv, W = st.wind, Hh = st.hit, m = max(W, Hh), t = st.t;
    for (const sd of [-1, 1]) {
      const hip = [sd * 0.18, -0.3, 0.36], [k, f] = leg(hip, sin(ph + (sd > 0 ? PI : 0)) * 0.55 * mv - 0.1, 0.17, 0.19, 0.5);
      P.push(Seg(hip, k, 0.075, FUR, { pat: mottle(0.2) }), C(k, f, 0.032, FURL), E(add(f, [0, 0.035, 0.012]), [0.04, 0.06, 0.02], PINK));
    }
    const F = [];
    F.push(E([0, -0.2, 0.42], [0.27, 0.3, 0.3], FUR, { pat: mottle(0.22) }), E([0, 0.13, 0.42], [0.22, 0.3, 0.26], FUR, { pat: mottle(0.22) }), E([0, 0, 0.3], [0.19, 0.35, 0.14], FURL));
    for (let i = 0; i < 5; i++) {
      const y = -0.32 + i * 0.13, z = 0.7 - abs(y + 0.06) * 0.3;
      F.push(E([0, y, z], [0.12 - 0.012 * abs(i - 2), 0.085, 0.045], PLATE, { rot: [0, -0.3, 0], gl: 0.3, pat: mottle(0.15) }));
      F.push(C([0, y, z + 0.03], [0, y - 0.07, z + 0.11], 0.018, [196, 186, 160]));
    }
    const hy = 0.47 + 0.08 * Hh;
    const head = E([0, hy, 0.5], [0.15, 0.2, 0.15], FUR, { pat: mottle(0.2) });
    F.push(head, E([0, hy + 0.2, 0.45], [0.085, 0.13, 0.08], FURL), E([0, hy + 0.33, 0.47], [0.03, 0.026, 0.026], [204, 110, 120], { gl: 0.8 }));
    F.push(E([0, hy + 0.14, 0.37 - 0.07 * m], [0.07, 0.1, 0.035], FURL));
    if (m > 0.05) F.push(E([0, hy + 0.2, 0.4 - 0.035 * m], [0.055, 0.06, 0.035 * m], MAW));
    for (const sd of [-1, 1]) {
      F.push(B([sd * 0.018, hy + 0.31, 0.375], [0.013, 0.008, 0.045], [232, 214, 140], { gl: 0.5 }), B([sd * 0.015, hy + 0.23, 0.39 - 0.07 * m], [0.011, 0.008, 0.03], [232, 214, 140]));
      F.push(E([sd * 0.085, hy + 0.1, 0.56], [0.03, 0.03, 0.03], REDG, { e: 1 }));
      F.push(E([sd * 0.12, hy - 0.08, 0.67], [0.08, 0.025, 0.1], FUR, { rot: [sd * 0.3, 0, sd * 0.4] }), E([sd * 0.115, hy - 0.06, 0.67], [0.06, 0.012, 0.075], EARI, { rot: [sd * 0.3, 0, sd * 0.4] }));
      F.push(C([sd * 0.06, hy + 0.24, 0.44], [sd * 0.22, hy + 0.28, 0.48], 0.005, [210, 200, 190]), C([sd * 0.06, hy + 0.24, 0.43], [sd * 0.21, hy + 0.26, 0.37], 0.005, [210, 200, 190]));
      const sh = [sd * 0.15, 0.25, 0.32], [k, f] = leg(sh, sin(ph + (sd > 0 ? 0 : PI)) * 0.5 * mv + 0.05, 0.14, 0.17, 0.25);
      F.push(C(sh, k, 0.04, FUR), C(k, f, 0.03, FURL), E(add(f, [0, 0.03, 0.012]), [0.035, 0.05, 0.02], PINK));
    }
    turn(F, [0, -0.3, 0.32], 0, W * 0.55 - Hh * 0.12, 0);
    shift(F, [0, 0.22 * Hh - 0.06 * W, 0]);
    P.push(...F);
    const pts = [[0, -0.48, 0.38]];
    for (let i = 0; i < 8; i++) { const a = sin(t * 3 + i * 0.6) * 0.3, p = pts[i]; pts.push(add(p, mul(nrm([sin(a), -cos(a), -0.3 + i * 0.12]), 0.085))); }
    pts.slice(1).forEach((p, i) => P.push(C(pts[i], p, 0.045 * (1 - i / 9) + 0.01, i % 2 ? [176, 120, 124] : [150, 100, 106])));
    return { p: P, head, hr: 0.15, fr: 0.45 };
  }

  // Gloom Bat: a round ball of fur with one huge slit-pupilled eye, tall ragged ears, hooked feet and wide
  // leathery wings with their finger bones showing.
  function bat(st) {
    const P = [], t = st.t, W = st.wind, Hh = st.hit;
    const fl = sin(t * 11 + st.seed * 6), th = 0.35 + 0.55 * fl * (1 - W) + 0.7 * W - 0.3 * Hh;
    const bz = fl * 0.03, by = -0.08 * W + 0.3 * Hh, bzz = -0.1 * Hh;
    const o = [0, by, bzz + bz];
    const body = E(add(o, [0, 0, 0.5]), [0.19, 0.17, 0.23], BATF, { pat: mottle(0.25) });
    P.push(body, E(add(o, [0, 0.07, 0.42]), [0.13, 0.1, 0.12], [104, 86, 116], { pat: mottle(0.2) }));
    P.push(E(add(o, [0, 0.12, 0.56]), [0.105, 0.085, 0.1], [240, 210, 70], { e: 1, pat: q => q[1] > 0.6 && abs(q[0]) < 0.17 ? DARKP : q[1] < 0.2 ? [60, 40, 70] : null }));
    P.push(E(add(o, [0, 0.15, 0.63 - 0.02 * W]), [0.12, 0.05, 0.035], BATF));
    for (const sd of [-1, 1]) {
      P.push(E(add(o, [sd * 0.09, 0, 0.8]), [0.045, 0.022, 0.14], BATF, { rot: [0, 0, sd * 0.35] }), E(add(o, [sd * 0.09, 0.02, 0.79]), [0.028, 0.01, 0.1], EARI, { rot: [0, 0, sd * 0.35] }));
      P.push(B(add(o, [sd * 0.032, 0.15, 0.43]), [0.01, 0.008, 0.03], TOOTH));
      P.push(...chain([add(o, [sd * 0.06, -0.02, 0.3]), add(o, [sd * 0.07, 0, 0.18]), add(o, [sd * 0.07, 0.05, 0.13])], 0.016, 0.01, [200, 190, 170]));
      const dir = a => nrm([sd * cos(a), 0.05, sin(a)]), S = add(o, [sd * 0.16, 0, 0.58]), wr = add(S, mul(dir(th), 0.32));
      P.push(C(S, wr, 0.02, [96, 74, 104]), C(wr, add(wr, mul(dir(th + 0.6), 0.06)), 0.012, [200, 190, 170]));
      const tips = [[0.35, 0.3], [0.9, 0.28], [1.5, 0.22]].map(([a, l]) => add(wr, mul(dir(th - a), l)));
      for (const tp of tips) P.push(C(wr, tp, 0.01, [96, 74, 104]));
      const memb = (c, a, r) => E(c, r, MEMB, { ax: [dir(a), [0, 1, 0], nrm(cross(dir(a), [0, 1, 0]))], pat: mottle(0.15) });
      P.push(memb(mul(add(add(S, wr), add(tips[2], add(o, [sd * 0.08, 0, 0.42]))), 0.25), th - 0.75, [0.21, 0.012, 0.16]));
      P.push(memb(mul(add(add(wr, tips[0]), add(tips[1], tips[2])), 0.25), th - 0.85, [0.19, 0.012, 0.14]));
    }
    turn(P, add(o, [0, 0, 0.5]), 0, -0.4 * Hh, 0);
    return { p: P, head: body, hr: 0.23, fr: 0.25 };
  }

  // Drowned Husk: a bloated drowned sailor, hunched, head sunk between its shoulders, kelp hanging off it,
  // an anchor chain round its gut and one arm swollen into a barnacle-crusted club.
  function husk(st) {
    const P = [], ph = st.ph, mv = st.mv, W = st.wind, Hh = st.hit, t = st.t;
    const bob = abs(sin(ph)) * 0.02 * mv;
    for (const sd of [-1, 1]) {
      const hip = [sd * 0.13, 0, 0.32 + bob], [k, f] = leg(hip, sin(ph + (sd > 0 ? PI : 0)) * 0.35 * mv, 0.16, 0.16, 0.2);
      P.push(C(hip, k, 0.068, SKIN2), C(k, f, 0.058, SKIN2), E(add(f, [sd * 0.01, 0.05, 0.03]), [0.07, 0.1, 0.04], SKIN2));
    }
    P.push(E([0, 0.06, 0.42 + bob], [0.25, 0.23, 0.22], SKIN, { pat: q => nz(mul(q, 1.4)) > 0.35 ? [150, 160, 140] : 1 + nz(q) * 0.15 }));
    for (let i = 0; i < 9; i++) { const a = i / 9 * PI * 2; P.push(E([cos(a) * 0.25, 0.06 + sin(a) * 0.235, 0.36 + bob + sin(a * 2) * 0.012], [0.032, 0.016, 0.024], [120, 80, 56], { rot: [a + PI / 2, 0, 0], gl: 0.4 })); }
    const U = [];
    U.push(E([0, -0.02, 0.64 + bob], [0.28, 0.2, 0.17], SKIN, { pat: mottle(0.18) }), E([0, -0.13, 0.73 + bob], [0.2, 0.15, 0.12], SKIN, { pat: mottle(0.18) }));
    const head = E([0, 0.16, 0.76 + bob], [0.1, 0.1, 0.09], SKIN, { pat: mottle(0.15) });
    U.push(head, E([0, 0.22, 0.8 + bob], [0.09, 0.05, 0.028], SKIN2));
    const jd = 0.05 * max(W, Hh * 0.6);
    U.push(E([0, 0.235, 0.725 + bob - jd * 0.5], [0.075, 0.05, 0.02 + jd * 0.5], MAW), E([0, 0.22, 0.695 + bob - jd], [0.09, 0.075, 0.03], SKIN2, { pat: mottle(0.2) }));
    for (let i = 0; i < 5; i++) U.push(B([-0.06 + i * 0.03, 0.283, 0.73 + bob - jd + (i % 2) * 0.006], [0.008, 0.006, 0.02], [216, 206, 150]));
    for (const sd of [-1, 1]) U.push(E([sd * 0.045, 0.255, 0.775 + bob], [0.019, 0.012, 0.016], [190, 255, 240], { e: 1 }));
    [[-0.2, 0.04, 0.74], [0.18, 0.06, 0.75], [0, 0.18, 0.84], [-0.08, 0.2, 0.82], [0.1, 0.12, 0.8], [-0.24, -0.1, 0.78]].forEach(([x, y, z], i) => {
      const pts = [[x, y, z + bob]];
      for (let j = 0; j < 3; j++) pts.push(add(pts[j], [sin(t * 1.4 + i + j) * 0.03, 0.02, -0.09]));
      U.push(...chain(pts, 0.016, 0.01, KELP));
    });
    [[0.2, 0.05, 0.76], [0.24, -0.02, 0.73], [-0.17, 0.07, 0.77], [0.02, -0.16, 0.82], [-0.1, -0.12, 0.83]].forEach(p => U.push(E(add(p, [0, 0, bob]), [0.026, 0.026, 0.02], BARN, { gl: 0.3 })));
    const shL = [-0.28, 0, 0.66 + bob], shR = [0.28, 0, 0.66 + bob], sw = sin(ph) * 0.06 * mv;
    const eL = add(shL, [-0.05, 0.08 - sw, -0.2]), hL = add(eL, [0, 0.1, -0.15]);
    U.push(C(shL, eL, 0.05, SKIN), C(eL, hL, 0.045, SKIN), E(hL, [0.05, 0.05, 0.05], SKIN2));
    const eR = add(shR, blend(st, [0.06, 0.06 + sw, -0.2], [0.04, -0.1, 0.17], [0, 0.22, -0.02]));
    const hR = add(eR, blend(st, [0.02, 0.12, -0.17], [0, -0.05, 0.22], [-0.03, 0.25, -0.12]));
    const cl = add(hR, mul(sub(hR, eR), 0.35)), fd = nrm(sub(cl, eR)), ax = along(fd);
    U.push(C(shR, eR, 0.07, SKIN), Seg(eR, cl, 0.12, SKIN2, { pat: mottle(0.25) }));
    [[0.3, 0], [0.5, 2.1], [0.65, 4.2], [0.8, 1], [0.9, 3.3], [0.45, 5.2]].forEach(([f, a]) => {
      const pos = add(add(eR, mul(sub(cl, eR), f)), add(mul(ax[0], cos(a) * 0.105), mul(ax[2], sin(a) * 0.105)));
      U.push(E(pos, [0.034, 0.034, 0.026], BARN, { ax: along(sub(pos, add(eR, mul(sub(cl, eR), f)))).map((v, i, A) => A[[0, 2, 1][i]]), gl: 0.3, pat: q => q[2] > 0.75 ? [150, 140, 116] : null }));
    });
    turn(U, [0, 0, 0.45 + bob], 0, -(0.32 + 0.14 * W - 0.3 * Hh), 0);
    P.push(...U);
    return { p: P, head, hr: 0.1, fr: 0.38 };
  }

  // Spore Shambler: a walking toadstool on two root legs - a broad violet cap with glowing spots and gills
  // under it, a ring skirt on its stalk, a carved face, tendril arms, and spores drifting round it.
  function shambler(st) {
    const P = [], ph = st.ph, mv = st.mv, W = st.wind, Hh = st.hit, t = st.t, m = max(W, Hh);
    const sx = sin(ph) * 0.035 * mv, bob = abs(sin(ph)) * 0.02 * mv;
    for (const sd of [-1, 1]) {
      const hip = [sd * 0.08, 0, 0.26 + bob], [k, f] = leg(hip, sin(ph + (sd > 0 ? PI : 0)) * 0.4 * mv, 0.13, 0.13, 0.25);
      P.push(C(hip, k, 0.052, STALK, { pat: mottle(0.1) }), C(k, f, 0.046, [206, 196, 170]));
      for (const a of [-0.7, 0, 0.7]) P.push(C(f, add(f, [sd * 0.03 + sin(a) * 0.07, cos(a) * 0.07, -0.005]), 0.018, [190, 176, 150]));
    }
    P.push(E([sx * 0.3, 0, 0.32 + bob], [0.12, 0.11, 0.1], STALK, { pat: mottle(0.1) }), E([sx * 0.6, 0.02, 0.46 + bob], [0.11, 0.1, 0.1], STALK, { pat: mottle(0.1) }));
    P.push(E([sx * 0.8, 0.03, 0.555 + bob], [0.17, 0.16, 0.024], SKIRT), E([sx * 0.8, 0.03, 0.535 + bob], [0.15, 0.14, 0.03], [196, 184, 158]));
    const U = [];
    U.push(E([sx, 0.04, 0.63 + bob], [0.1, 0.09, 0.1], STALK, { pat: mottle(0.1) }));
    for (const sd of [-1, 1]) U.push(E([sx + sd * 0.04, 0.125, 0.665 + bob], [0.024, 0.01, 0.012], [150, 255, 230], { e: 1, rot: [0, 0, sd * 0.25] }));
    U.push(E([sx, 0.13, 0.6 + bob], [0.032, 0.012, 0.01 + 0.02 * m], VOID));
    const cap = E([sx, 0.03, 0.8 + bob], [0.36, 0.36, 0.15], CAPC, { pat: spotP([110, 250, 220, 1], [236, 226, 206]), gl: 0.4 });
    U.push(cap, E([sx, 0.03, 0.75 + bob], [0.34, 0.34, 0.05], GILL, { pat: gillP }), E([sx, 0.03, 0.93 + bob], [0.08, 0.08, 0.05], CAPC, { pat: mottle(0.15) }));
    turn(U, [sx, 0.04, 0.62 + bob], 0, 0.32 * W - 0.48 * Hh, 0);
    P.push(...U);
    for (const sd of [-1, 1]) {
      const base = [sx + sd * 0.1, 0.03, 0.6 + bob], pts = [base];
      const d1 = blend(st, [sd * 0.4, 0.15, -0.9], [sd * 0.5, -0.2, 0.8], [sd * 0.15, 0.9, -0.3]);
      for (let j = 0; j < 3; j++) pts.push(add(pts[j], mul(nrm(add(d1, [0, sin(t * 2 + j + sd) * 0.2, -j * 0.25 * (1 - W)])), 0.11)));
      P.push(...chain(pts, 0.03, 0.016, [212, 200, 174]));
    }
    for (let i = 0; i < 6; i++) {
      const a = t * 0.7 + i * 1.05, k = (t * 0.25 + i * 0.17) % 1;
      P.push(E([cos(a) * 0.45, sin(a) * 0.45, 0.45 + k * 0.6], [0.018, 0.018, 0.018], SPORE, { e: 1 }));
    }
    if (Hh > 0.05) for (let i = 0; i < 9; i++) { const a = i * 0.7, r = 0.08 + 0.3 * Hh; P.push(E([cos(a) * r, 0.3 + 0.35 * Hh, 0.6 + sin(a) * r * 0.6], [0.025, 0.025, 0.025], SPORE, { e: 1 })); }
    return { p: P, head: cap, hr: 0.15, fr: 0.32 };
  }

  // Cinder Imp: a squat imp of cracked coal with magma glowing in the seams, a crown of live flame, coal horns,
  // a burning grin, stubby wings and an ember on its tail. Winds a fireball up in its fist.
  function imp(st) {
    const P = [], ph = st.ph, mv = st.mv, W = st.wind, Hh = st.hit, t = st.t, m = max(W, Hh);
    const bob = abs(sin(ph)) * 0.03 * mv + sin(t * 3) * 0.008;
    for (const sd of [-1, 1]) {
      const hip = [sd * 0.09, 0, 0.3 + bob], [k, f] = leg(hip, sin(ph + (sd > 0 ? PI : 0)) * 0.5 * mv + 0.15, 0.14, 0.16, 0.6);
      P.push(C(hip, k, 0.05, COAL, { pat: magmaP(0.12) }), C(k, f, 0.04, COAL), B(add(f, [0, 0.04, 0.02]), [0.045, 0.07, 0.025], COAL, { pat: magmaP(0.1) }));
    }
    P.push(E([0, 0, 0.45 + bob], [0.19, 0.16, 0.19], COAL, { pat: magmaP(0.15) }), E([0, 0.1, 0.43 + bob], [0.12, 0.08, 0.12], COAL, { pat: magmaP(0.3) }));
    const head = E([0, 0.04, 0.74 + bob], [0.12, 0.11, 0.1], COAL, { pat: magmaP(0.12) });
    P.push(head);
    for (const sd of [-1, 1]) {
      P.push(E([sd * 0.045, 0.13, 0.755 + bob], [0.026, 0.012, 0.018], [255, 244, 160], { e: 1, rot: [0, 0, -sd * 0.3] }));
      P.push(...chain([[sd * 0.09, 0.02, 0.8 + bob], [sd * 0.15, 0.06, 0.88 + bob], [sd * 0.14, 0.12, 0.94 + bob]], 0.03, 0.012, [40, 34, 34]));
      P.push(E([sd * 0.17, -0.12, 0.6 + bob], [0.14, 0.012, 0.085], [86, 34, 30], { rot: [sd * 0.4, 0, sd * (0.5 + 0.25 * sin(t * 7))], pat: magmaP(0.06) }));
    }
    P.push(E([0, 0.135, 0.685 + bob], [0.07, 0.015, 0.02 + 0.025 * m], [255, 160, 50], { e: 1 }));
    for (let i = 0; i < 3; i++) P.push(B([-0.04 + i * 0.04, 0.15, 0.69 + bob], [0.008, 0.006, 0.012], [30, 20, 20]));
    const fc = [[255, 214, 90], [255, 140, 40], [240, 80, 24]];
    for (let i = 0; i < 5; i++) { const h = 0.08 + 0.05 * sin(t * 14 + i * 1.7); P.push(E([-0.08 + i * 0.04, -0.01, 0.82 + bob + h * 0.6], [0.036, 0.036, h], fc[i % 3], { e: 1 })); }
    const shL = [-0.19, 0, 0.56 + bob], shR = [0.19, 0, 0.56 + bob], sw = sin(ph) * 0.05 * mv;
    const eL = add(shL, [-0.05, 0.06 - sw, -0.12]), hL = add(eL, [0, 0.1, -0.06]);
    const eR = add(shR, blend(st, [0.05, 0.06 + sw, -0.12], [0.05, -0.1, 0.1], [0, 0.15, 0.03]));
    const hR = add(eR, blend(st, [0, 0.1, -0.06], [0, -0.08, 0.12], [0, 0.15, 0]));
    for (const [s, e, h] of [[shL, eL, hL], [shR, eR, hR]]) {
      P.push(C(s, e, 0.042, COAL, { pat: magmaP(0.1) }), C(e, h, 0.036, COAL), E(h, [0.04, 0.04, 0.04], COAL));
      const fd = nrm(sub(h, e));
      for (const a of [-0.5, 0, 0.5]) P.push(C(h, add(h, mul(nrm(add(fd, [sin(a) * 0.6, 0, -0.3])), 0.06)), 0.01, [30, 24, 24]));
    }
    if (W > 0.05) { const r = 0.03 + 0.07 * W * (1 + 0.1 * sin(t * 30)); P.push(E(add(hR, [0, 0, 0.06]), [r, r, r], FIRE, { e: 1, pat: q => q[2] > 0.4 ? [255, 230, 120, 1] : null })); }
    const tp = [[0, -0.15, 0.36 + bob]];
    for (let i = 0; i < 5; i++) tp.push(add(tp[i], mul(nrm([sin(t * 2 + i) * 0.4, -1, -0.3 + i * 0.35]), 0.08)));
    P.push(...chain(tp, 0.03, 0.014, COAL), E(tp[5], [0.035, 0.035, 0.045], [255, 170, 60], { e: 1 }));
    return { p: P, head, hr: 0.1, fr: 0.28 };
  }

  // Frost Wraith: a floating shroud of clear ice that tapers to a trailing wisp, a hood around a black void
  // with two white-blue eyes, a crown of ice shards, a glowing frost heart and long arms with icicle claws.
  function wraith(st) {
    const P = [], W = st.wind, Hh = st.hit, t = st.t;
    const sx = sin(t * 1.3) * 0.02;
    const IG = { gs: 0.36, gl: 0.9 };
    P.push(E([sx, 0, 0.62], [0.19, 0.14, 0.2], ICE, IG));
    for (let i = 0; i < 5; i++) {   // the robe narrows into a trailing wisp that lags behind as it drifts
      const k = (i + 1) / 5, w = 0.19 * (1 - k * 0.8);
      P.push(E([sx + sin(t * 2 + i * 0.7) * 0.03 * k * 3, -0.04 - k * 0.14, 0.5 - k * 0.42], [w, w * 0.8, 0.09], ICE, IG));
    }
    for (let i = 0; i < 7; i++) {   // ragged strips hanging from the robe
      const a = (i / 7) * PI * 2 + 0.3, r = 0.15, top = [sx + cos(a) * r, sin(a) * r * 0.8, 0.5];
      const bot = add(top, [cos(a) * 0.05 + sin(t * 2.2 + i) * 0.03, sin(a) * 0.04 - 0.04, -0.2 - (i % 3) * 0.05]);
      P.push(Seg(top, bot, 0.035, ICE, Object.assign({ wz: 0.008, hint: [cos(a), sin(a), 0] }, IG)));
    }
    P.push(E([sx, -0.02, 0.76], [0.25, 0.16, 0.085], HOOD, { pat: mottle(0.12) }));
    for (const sd of [-1, 1]) P.push(Seg([sx + sd * 0.2, -0.04, 0.76], [sx + sd * 0.24, -0.06, 0.52 + sin(t * 2 + sd) * 0.02], 0.06, HOOD, { wz: 0.015, hint: [0, 1, 0], pat: mottle(0.12) }));
    const pr = 0.06 * (1 + 0.15 * sin(t * 5));
    P.push(E([sx, 0.02, 0.63], [pr, pr, pr], [170, 240, 255], { e: 1 }));
    const hood = E([sx, 0, 0.87], [0.13, 0.13, 0.14], HOOD, { pat: mottle(0.12) });
    P.push(hood, E([sx, -0.07, 0.97], [0.06, 0.06, 0.08], HOOD), E([sx, 0.085, 0.85], [0.086, 0.06, 0.095], VOID));
    for (const sd of [-1, 1]) P.push(E([sx + sd * 0.032, 0.137, 0.865], [0.018, 0.01, 0.012], [226, 250, 255], { e: 1 }));
    for (let i = 0; i < 5; i++) {
      const a = (i - 2) * 0.5, dir = nrm([sin(a) * 0.55, -0.15, 1]), base = [sx + sin(a) * 0.1, 0.02 - abs(a) * 0.03, 0.96];
      const l = 0.05 + (i === 2 ? 0.04 : i % 2 ? 0.015 : 0.03);
      P.push(B(add(base, mul(dir, l)), [0.017, l, 0.011], SHARD, { ax: along(dir, [0, 1, 0]), gl: 1 }));
    }
    for (const sd of [-1, 1]) {
      const sh = [sx + sd * 0.21, 0, 0.74];
      const e = add(sh, blend(st, [sd * 0.06, 0.08, -0.16], [sd * 0.12, -0.02, 0.14], [-sd * 0.04, 0.2, 0])), h = add(e, blend(st, [0, 0.1, -0.12], [sd * 0.04, 0.02, 0.16], [-sd * 0.06, 0.18, -0.04]));
      P.push(C(sh, e, 0.03, ARMI), C(e, h, 0.026, ARMI), E(h, [0.032, 0.032, 0.03], ARMI));
      const fd = nrm(sub(h, e));
      for (const a of [-0.45, 0, 0.45]) P.push(C(h, add(h, mul(nrm(add(fd, [sin(a) * 0.7, 0, cos(a) * 0.1 - 0.15])), 0.1)), 0.01, SHARD, { gl: 1 }));
    }
    turn(P, [sx, 0, 0.5], 0, 0.15 * W - 0.25 * Hh, 0);
    return { p: P, head: hood, hr: 0.14, fr: 0.2 };
  }

  const MODELS = { slug, skeleton, rat, bat, husk, shambler, imp, wraith };
  const VARIANT = {
    slug_m: ['slug', [1.15, 0.7, 1.1]], skeleton_b: ['skeleton', [1, 0.95, 0.85], 1], rat_m: ['rat', [0.8, 0.75, 0.75]], husk_b: ['husk', [0.8, 0.95, 1.1], 1],
    shambler_m: ['shambler', [0.9, 1.1, 0.8]], shambler_b: ['shambler', [1.1, 0.9, 1.15], 1], skeleton_m: ['skeleton', [0.6, 0.5, 0.45]], imp_b: ['imp', [1.1, 0.85, 0.7], 1],
    wraith_m: ['wraith', [0.9, 0.85, 1]], wraith_b: ['wraith', [1.05, 1.05, 1.1], 1],
  };
  const variant = art => { const v = VARIANT[art]; return v ? { base: v[0], tint: v[1], crown: !!v[2] } : { base: art, tint: null, crown: false }; };
  function crownOn(c, r) {
    const P = [], o = add(c, [0, 0, r * 0.82]);
    P.push(E(o, [r * 0.78, r * 0.78, r * 0.2], GOLD, { gl: 0.9 }));
    for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; P.push(B(add(o, [cos(a) * r * 0.7, sin(a) * r * 0.7, r * 0.28]), [r * 0.1, r * 0.1, r * 0.22], GOLD, { rot: [a, 0, 0], gl: 0.9 })); }
    P.push(E(add(o, [0, r * 0.76, 0]), [r * 0.13, r * 0.07, r * 0.13], [230, 40, 50], { e: 1 }));
    return P;
  }

  // ---------- renderer ----------
  const INF = 1e9;
  let SW = 0, SH = 0, mdep, gdep, mcol, gcol, CX, CY;
  function ensure(W, H) {
    if (SW === W && SH === H) return;
    SW = W; SH = H;
    mdep = new Float32Array(W * H).fill(INF); gdep = new Float32Array(W * H).fill(INF);
    mcol = new Uint32Array(W * H); gcol = new Uint32Array(W * H); CX = new Float32Array(W); CY = new Float32Array(W);
  }
  let Lx, Ly, Lz, Hx, Hy, Hz, noGlow = false, tint = null, dark = 1;

  function shade(p, q0, q1, q2, nx, ny, nz_, vx, vy, vz) {
    let col = p.col, k = 1, em = p.e;
    if (p.pat) { const r = p.pat([q0, q1, q2]); if (r != null) { if (typeof r === 'number') k = r; else { col = r; if (r[3]) em = 1; } } }
    let r, g, b;
    if (em && !noGlow) { r = col[0]; g = col[1]; b = col[2]; }
    else {
      const lam = max(0, nx * Lx + ny * Ly + nz_ * Lz);
      const s = Math.round((0.3 + 0.8 * lam) * 7) / 7 * k * dark, fv = max(0, -(nx * vx + ny * vy + nz_ * vz)), rim = (1 - fv) * (1 - fv) * (1 - fv) * 0.35;
      let sp = 0;
      if (p.gl) { const h = max(0, nx * Hx + ny * Hy + nz_ * Hz); sp = p.gl * Math.pow(h, 28) * 220; }
      r = col[0] * (s + rim) + sp; g = col[1] * (s + rim) + sp; b = col[2] * (s + rim) + sp; em = 0;
    }
    if (tint) { r *= tint[0]; g *= tint[1]; b *= tint[2]; }
    return ((em && !noGlow ? 1 : 0) << 24 | min(255, b) << 16 | min(255, g) << 8 | min(255, r)) >>> 0;
  }

  // world-space copy of a prim with the camera folded in, plus its screen bounds
  function prep(p, T, R) {
    const { s } = T, wv = v => [v[0] * T.rx + v[1] * T.fx, v[0] * T.ry + v[1] * T.fy, v[2]];
    const wp = v => [T.x + s * (v[0] * T.rx + v[1] * T.fx), T.y + s * (v[0] * T.ry + v[1] * T.fy), T.z + s * v[2]];
    const cam = [R.ox, R.oy, R.oz];
    if (p.k === 1) {
      const a = wp(p.a), b = wp(p.b), r = p.r * s, ba = sub(b, a), oa = sub(cam, a), ob = sub(cam, b);
      p.W = { a, ba, baba: dot(ba, ba) || 1e-9, oa, ob, baoa: dot(ba, oa), oaoa: dot(oa, oa), r };
      const hh = min(1, max(0, dot(oa, ba) / (dot(ba, ba) || 1e-9))); if (Math.hypot(...sub(cam, add(a, mul(ba, hh)))) < r + 0.02) return null;
      return bound(mix(a, b, 0.5), Math.hypot(...ba) / 2 + r, R);
    }
    const c = wp(p.c), ax = p.ax.map(wv), rr = p.r.map(v => v * s), oc = sub(cam, c);
    if (p.k === 0) {
      const A = ax.map((v, i) => mul(v, 1 / rr[i])), o = A.map(v => dot(oc, v));
      if (o[0] * o[0] + o[1] * o[1] + o[2] * o[2] < 1.02) return null;
      p.W = { A, o };
      return bound(c, max(rr[0], rr[1], rr[2]), R);
    }
    p.W = { ax, h: rr, o: ax.map(v => dot(oc, v)) };
    return bound(c, Math.hypot(rr[0], rr[1], rr[2]), R);
  }
  function bound(c, rad, R) {
    const dx = c[0] - R.ox, dy = c[1] - R.oy, dep = R.dirX * dx + R.dirY * dy, W = R.W, H = R.H;
    if (dep + rad < 0.06) return null;
    if (dep - rad < 0.12) return [0, W - 1, 0, H - 1];
    const sx = W / 2 * (1 + (R.dirX * dy - R.dirY * dx) / R.FOV / dep), sy = R.horizon + (R.oz - c[2]) * H / dep;
    const ex = rad * (W / 2) / R.FOV / (dep - rad) + 2, ey = rad * H / (dep - rad) + 2;
    const b = [max(0, Math.floor(sx - ex)), min(W - 1, Math.ceil(sx + ex)), max(0, Math.floor(sy - ey)), min(H - 1, Math.ceil(sy + ey))];
    return b[0] > b[1] || b[2] > b[3] ? null : b;
  }

  function raster(p, bb, R) {
    const W = R.W, H = R.H, hz = R.horizon, db = R.dbuf, glass = p.gs > 0, dep = glass ? gdep : mdep, cb = glass ? gcol : mcol, w = p.W, ga = (p.gs * 255) << 24;
    for (let y = bb[2]; y <= bb[3]; y++) {
      const dz = -(y - hz) / H;
      for (let x = bb[0]; x <= bb[1]; x++) {
        const i = y * W + x, dx = CX[x], dy = CY[x];
        let t, nx, ny, nzz, q0 = 0, q1 = 0, q2 = 0;
        if (p.k === 0) {
          const A = w.A, d0 = dx * A[0][0] + dy * A[0][1] + dz * A[0][2], d1 = dx * A[1][0] + dy * A[1][1] + dz * A[1][2], d2 = dx * A[2][0] + dy * A[2][1] + dz * A[2][2];
          const o = w.o, a = d0 * d0 + d1 * d1 + d2 * d2, b = o[0] * d0 + o[1] * d1 + o[2] * d2, cc = o[0] * o[0] + o[1] * o[1] + o[2] * o[2] - 1, disc = b * b - a * cc;
          if (disc < 0) continue;
          t = (-b - sqrt(disc)) / a;
          if (t < 0.05 || t >= dep[i] || t >= db[i]) continue;
          q0 = o[0] + t * d0; q1 = o[1] + t * d1; q2 = o[2] + t * d2;
          nx = A[0][0] * q0 + A[1][0] * q1 + A[2][0] * q2; ny = A[0][1] * q0 + A[1][1] * q1 + A[2][1] * q2; nzz = A[0][2] * q0 + A[1][2] * q1 + A[2][2] * q2;
        } else if (p.k === 1) {
          const ba = w.ba, oa = w.oa, bard = ba[0] * dx + ba[1] * dy + ba[2] * dz, rdoa = dx * oa[0] + dy * oa[1] + dz * oa[2], rdrd = dx * dx + dy * dy + dz * dz;
          const A = w.baba * rdrd - bard * bard, Bq = w.baba * rdoa - w.baoa * bard, Cq = w.baba * w.oaoa - w.baoa * w.baoa - w.r * w.r * w.baba, h = Bq * Bq - A * Cq;
          if (h < 0 || A < 1e-12) continue;
          t = (-Bq - sqrt(h)) / A;
          const yv = w.baoa + t * bard;
          if (yv <= 0 || yv >= w.baba) {
            const oc = yv <= 0 ? oa : w.ob, b2 = dx * oc[0] + dy * oc[1] + dz * oc[2], c2 = oc[0] * oc[0] + oc[1] * oc[1] + oc[2] * oc[2] - w.r * w.r, h2 = b2 * b2 - rdrd * c2;
            if (h2 < 0) continue;
            t = (-b2 - sqrt(h2)) / rdrd;
          }
          if (t < 0.05 || t >= dep[i] || t >= db[i]) continue;
          const px_ = R.ox + t * dx - w.a[0], py_ = R.oy + t * dy - w.a[1], pz_ = R.oz + t * dz - w.a[2];
          const hh = min(1, max(0, (px_ * ba[0] + py_ * ba[1] + pz_ * ba[2]) / w.baba));
          nx = px_ - ba[0] * hh; ny = py_ - ba[1] * hh; nzz = pz_ - ba[2] * hh; q0 = hh;
        } else {
          const ax = w.ax, o = w.o, hv = w.h;
          let tn = -INF, tf = INF, ai = 0, miss = false;
          for (let k = 0; k < 3; k++) {
            const d = dx * ax[k][0] + dy * ax[k][1] + dz * ax[k][2];
            if (abs(d) < 1e-9) { if (abs(o[k]) > hv[k]) { miss = true; break; } continue; }
            let t1 = (-hv[k] - o[k]) / d, t2 = (hv[k] - o[k]) / d; if (t1 > t2) { const s = t1; t1 = t2; t2 = s; }
            if (t1 > tn) { tn = t1; ai = k; } if (t2 < tf) tf = t2;
          }
          if (miss || tn > tf || tn < 0.05) continue;
          t = tn;
          if (t >= dep[i] || t >= db[i]) continue;
          const d = dx * ax[ai][0] + dy * ax[ai][1] + dz * ax[ai][2], sg = d > 0 ? -1 : 1;
          nx = ax[ai][0] * sg; ny = ax[ai][1] * sg; nzz = ax[ai][2] * sg;
          if (p.pat) { q0 = (o[0] + t * (dx * ax[0][0] + dy * ax[0][1] + dz * ax[0][2])) / hv[0]; q1 = (o[1] + t * (dx * ax[1][0] + dy * ax[1][1] + dz * ax[1][2])) / hv[1]; q2 = (o[2] + t * (dx * ax[2][0] + dy * ax[2][1] + dz * ax[2][2])) / hv[2]; }
        }
        const nl = 1 / (Math.hypot(nx, ny, nzz) || 1), il = 1 / Math.hypot(dx, dy, dz);
        dep[i] = t;
        cb[i] = glass ? ((shade(p, q0, q1, q2, nx * nl, ny * nl, nzz * nl, dx * il, dy * il, dz * il) & 0xffffff) | ga) >>> 0 : shade(p, q0, q1, q2, nx * nl, ny * nl, nzz * nl, dx * il, dy * il, dz * il);
      }
    }
  }

  // a soft dark blot on the floor under the monster
  function shadow(T, rad, strength, R) {
    const W = R.W, H = R.H, z = T.z0, px = R.px, db = R.dbuf;
    if (R.oz <= z + 0.01) return;
    const bb = bound([T.x, T.y, z], rad, R); if (!bb) return;
    for (let y = max(bb[2], Math.ceil(R.horizon) + 1); y <= bb[3]; y++) {
      const dz = -(y - R.horizon) / H, t = (z - R.oz) / dz;
      for (let x = bb[0]; x <= bb[1]; x++) {
        const i = y * W + x;
        if (abs(db[i] - t) > 0.12) continue;
        const ex = R.ox + t * CX[x] - T.x, ey = R.oy + t * CY[x] - T.y, d2 = (ex * ex + ey * ey) / (rad * rad);
        if (d2 >= 1) continue;
        const k = 1 - strength * (1 - d2), c = px[i];
        px[i] = 0xff000000 | (((c >> 16) & 255) * k) << 16 | (((c >> 8) & 255) * k) << 8 | (c & 255) * k;
      }
    }
  }

  function compose(bb, T, R) {
    const W = R.W, px = R.px, db = R.dbuf, fogF = R.fogF, fl = R.flick, tn = R.tint, thr = 0.07 * T.s;
    const [x0, x1, y0, y1] = bb, mf = T.minFog, fog = d => min(1, max(mf, fogF(d)) * fl);
    let top = INF;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * W + x, sd = mdep[i], gd = gdep[i], near = sd < gd ? sd : gd;
      if (near >= INF) {
        let nd = INF, nc = 0;
        if (x > x0) { const j = i - 1, d = min(mdep[j], gdep[j]); if (d < nd) { nd = d; nc = j; } }
        if (x < x1) { const j = i + 1, d = min(mdep[j], gdep[j]); if (d < nd) { nd = d; nc = j; } }
        if (y > y0) { const j = i - W, d = min(mdep[j], gdep[j]); if (d < nd) { nd = d; nc = j; } }
        if (y < y1) { const j = i + W, d = min(mdep[j], gdep[j]); if (d < nd) { nd = d; nc = j; } }
        if (nd < INF && nd < db[i]) {
          const c = mdep[nc] <= gdep[nc] ? mcol[nc] : gcol[nc], f = fog(nd) * 0.22;
          px[i] = 0xff000000 | (((c >> 16) & 255) * f * tn[2] + 3) << 16 | (((c >> 8) & 255) * f * tn[1] + 3) << 8 | ((c & 255) * f * tn[0] + 3);
          db[i] = nd; if (y < top) top = y;
        }
        continue;
      }
      if (near >= db[i]) continue;
      if (y < top) top = y;
      let r, g, b;
      if (sd < INF) {
        const c = mcol[i];
        let k = c >>> 24 ? 1 : fog(sd);
        const nb = min(x > x0 ? mdep[i - 1] : INF, x < x1 ? mdep[i + 1] : INF, y > y0 ? mdep[i - W] : INF, y < y1 ? mdep[i + W] : INF);
        if (nb < sd - thr) k *= 0.5;
        const tr = c >>> 24 ? 1 : tn[0], tg = c >>> 24 ? 1 : tn[1], tb = c >>> 24 ? 1 : tn[2];
        r = (c & 255) * k * tr; g = ((c >> 8) & 255) * k * tg; b = ((c >> 16) & 255) * k * tb;
      } else { const c = px[i]; r = c & 255; g = (c >> 8) & 255; b = (c >> 16) & 255; }
      if (gd < sd) {
        const c = gcol[i], a = (c >>> 24) / 255, f = fog(gd);
        r = r * (1 - a) + (c & 255) * f * tn[0] * a; g = g * (1 - a) + ((c >> 8) & 255) * f * tn[1] * a; b = b * (1 - a) + ((c >> 16) & 255) * f * tn[2] * a;
      }
      if (T.flash) { r = r * 0.35 + 166; g = g * 0.35 + 140; b = b * 0.35 + 140; }
      px[i] = 0xff000000 | min(255, b) << 16 | min(255, g) << 8 | min(255, r);
      db[i] = near;
    }
    for (let y = y0; y <= y1; y++) { const a = y * W + x0, b = y * W + x1 + 1; mdep.fill(INF, a, b); gdep.fill(INF, a, b); }
    return top;
  }

  // items: [{ kind, x, y, z, s, face, st, tint, crown, flash, minFog, e }], far to near
  // R: { W, H, horizon, px, dbuf, ox, oy, oz, dirX, dirY, plX, plY, FOV, fogF, flick, tint }
  function draw(items, R) {
    ensure(R.W, R.H);
    for (let x = 0; x < R.W; x++) { const k = 2 * x / R.W - 1; CX[x] = R.dirX + R.plX * k; CY[x] = R.dirY + R.plY * k; }
    const pf = 0.45 / R.FOV;
    [Lx, Ly, Lz] = nrm([-R.dirX - R.plX * pf, -R.dirY - R.plY * pf, 0.85]);
    [Hx, Hy, Hz] = nrm([Lx - R.dirX, Ly - R.dirY, Lz]);
    for (const it of items) {
      const make = MODELS[it.kind]; if (!make) continue;
      const M = make(it.st), ps = M.p;
      if (it.crown) ps.push(...crownOn(M.head.k === 1 ? M.head.a : M.head.c, M.hr || 0.1));
      const dk = ease(it.st.dead || 0);
      if (dk > 0 && !M.own) { turn(ps, [0, 0, 0], 0, dk * PI / 2 * 0.97, 0); shift(ps, [0, 0, dk * 0.04]); }
      const T = { x: it.x, y: it.y, z: it.z, z0: it.z0, s: it.s, fx: cos(it.face), fy: sin(it.face), rx: -sin(it.face), ry: cos(it.face), flash: it.flash, minFog: it.minFog || 0 };
      noGlow = dk > 0.6; dark = 1 - 0.4 * dk; tint = it.tint;
      shadow(T, (M.fr || 0.3) * it.s * (it.z > it.z0 + 0.05 ? 0.7 : 1), it.z > it.z0 + 0.05 ? 0.25 : 0.42, R);
      let bb = null;
      const list = [];
      for (const p of ps) { const b = prep(p, T, R); if (!b) continue; list.push([p, b]); bb = bb ? [min(bb[0], b[0]), max(bb[1], b[1]), min(bb[2], b[2]), max(bb[3], b[3])] : b.slice(); }
      if (!bb) { if (it.e) it.e.proj = null; continue; }
      bb = [max(0, bb[0] - 1), min(R.W - 1, bb[1] + 1), max(0, bb[2] - 1), min(R.H - 1, bb[3] + 1)];
      for (const [p, b] of list) raster(p, b, R);
      const top = compose(bb, T, R);
      if (it.e) it.e.proj = top < INF ? { x: (bb[0] + bb[1]) / 2, top, depth: R.dirX * (it.x - R.ox) + R.dirY * (it.y - R.oy) } : null;
    }
    tint = null; noGlow = false; dark = 1;
  }

  return { draw, variant, kinds: Object.keys(MODELS) };
})();
