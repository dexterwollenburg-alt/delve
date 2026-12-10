'use strict';
// Isometric overworld: click a tile to walk there, click the crypt to enter it.
const Overworld = (() => {
  const N = 32, HW = 32, HH = 16;
  const GRASS = 0, PATH = 1, WATER = 2, SAND = 3, STONE = 4;
  const tiles = new Uint8Array(N * N), block = new Uint8Array(N * N);
  const objs = [];
  let ground = null, OX = 0, OY = 0;
  const CRYPT = { x: 21, y: 8, ax: 22, ay: 10 };   // 2x2 footprint, door faces +y; approach tile (22,10)
  const CAMP = { x: 7, y: 24 };
  const TOWN = { x: 21, y: 20, ax: 22, ay: 23 };   // 3x3 walled town, gate on the +y side
  const pl = { x: 8.5, y: 23.5, path: [], anim: 0, flip: false, moving: false, onArrive: null };
  const cam = { x: 0, y: 0, snap: true };
  const heroFrames = [Art.hero(0), Art.hero(1), Art.hero(2)];
  let time = 0, hoverTile = null, hoverObj = null, marker = null, sparkles = [];

  const iso = (x, y) => [OX + (x - y) * HW, OY + (x + y) * HH];
  const inb = (x, y) => x >= 0 && y >= 0 && x < N && y < N;
  const free = (x, y) => inb(x, y) && !block[y * N + x];

  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy), 0, 1);
    return Math.hypot(px - ax - dx * t, py - ay - dy * t);
  }
  const WP2 = [[14.5, 19.5], [17.5, 21.5], [20, 23.4], [22.5, 23.6]];
  const WP = [[8.5, 23.5], [11.5, 21.5], [14.5, 19.5], [16.5, 16], [19, 13], [22.5, 10.5]];
  function pathDist(x, y) {
    let m = 1e9;
    for (let i = 0; i < WP.length - 1; i++) m = Math.min(m, segDist(x, y, WP[i][0], WP[i][1], WP[i + 1][0], WP[i + 1][1]));
    for (let i = 0; i < WP2.length - 1; i++) m = Math.min(m, segDist(x, y, WP2[i][0], WP2[i][1], WP2[i + 1][0], WP2[i + 1][1]));
    return m;
  }

  function build() {
    const r = mulberry32(4242);
    const ccx = CRYPT.x + 1, ccy = CRYPT.y + 1;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const cx = x + 0.5, cy = y + 0.5, i = y * N + x;
      const lake = Math.hypot(cx - 8, cy - 8) + Math.sin(x * 1.3 + y * 0.7) * 0.6 + Math.cos(y * 1.1 - x * 0.5) * 0.5;
      let t = GRASS;
      if (lake < 4.3) t = WATER; else if (lake < 5.4) t = SAND;
      if (t !== WATER && pathDist(cx, cy) < 0.8) t = PATH;
      if (Math.hypot(cx - ccx, cy - ccy) < 3.2) t = STONE;
      if (Math.hypot(cx - CAMP.x - 0.5, cy - CAMP.y - 0.5) < 1.9) t = PATH;
      if (x >= TOWN.x && x < TOWN.x + 3 && y >= TOWN.y && y < TOWN.y + 3) t = STONE;
      tiles[i] = t;
      if (t === WATER) block[i] = 1;
    }
    objs.push({ type: 'crypt', x: CRYPT.x, y: CRYPT.y, depth: CRYPT.x + CRYPT.y + 2, label: 'The Endless Labyrinth', hint: 'Click to enter · it has no bottom' });
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) block[(CRYPT.y + dy) * N + CRYPT.x + dx] = 1;
    objs.push({ type: 'town', x: TOWN.x, y: TOWN.y, depth: TOWN.x + TOWN.y + 3, label: 'Brackenford', hint: 'Market town · shops and a job board' });
    for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) block[(TOWN.y + dy) * N + TOWN.x + dx] = 1;
    objs.push({ type: 'sign', x: 20, y: 24, depth: 44, label: 'Signpost', hint: '"Brackenford. Travellers welcome."' });
    block[24 * N + 20] = 1;
    objs.push({ type: 'camp', x: CAMP.x, y: CAMP.y, depth: CAMP.x + CAMP.y + 1, label: 'Campfire', hint: 'You respawn here' });
    block[CAMP.y * N + CAMP.x] = 1;
    objs.push({ type: 'sign', x: 24, y: 11, depth: 36, label: 'Weathered sign', hint: '"The Endless Labyrinth. No one has found the bottom."' });
    block[11 * N + 24] = 1;

    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x;
      if (tiles[i] !== GRASS || block[i]) continue;
      const cx = x + 0.5, cy = y + 0.5;
      const edge = Math.min(x, y, N - 1 - x, N - 1 - y);
      const dp = pathDist(cx, cy), dc = Math.hypot(cx - CAMP.x - 0.5, cy - CAMP.y - 0.5), dk = Math.hypot(cx - ccx, cy - ccy);
      const dt_ = Math.hypot(cx - TOWN.x - 1.5, cy - TOWN.y - 1.5);
      const clear = dp > 1.7 && dc > 3.2 && dk > 3.8 && dt_ > 3.4;
      const p = !clear ? 0 : edge < 2 ? 0.9 : edge < 4 ? 0.5 : 0.07;
      const roll = r();
      if (roll < p) { objs.push({ type: 'tree', x, y, depth: x + y + 1, s: 0.8 + r() * 0.45, pine: r() < 0.4, v: r() }); block[i] = 1; }
      else if (clear && edge >= 2 && roll < p + 0.025) { objs.push({ type: 'rock', x, y, depth: x + y + 1, s: 0.7 + r() * 0.5, v: r() }); block[i] = 1; }
    }
    renderGround();
    for (let i = 0; i < 40; i++) {
      let x, y; do { x = (r() * N) | 0; y = (r() * N) | 0; } while (tiles[y * N + x] !== WATER);
      sparkles.push({ x: x + r(), y: y + r(), ph: r() * 6.28, sp: 0.8 + r() });
    }
  }

  function diamondPath(g, x, y, inset = 0) {
    const a = iso(x, y), b = iso(x + 1, y), c = iso(x + 1, y + 1), d = iso(x, y + 1);
    g.beginPath();
    g.moveTo(a[0], a[1] + inset); g.lineTo(b[0] - inset * 2, b[1]); g.lineTo(c[0], c[1] - inset); g.lineTo(d[0] + inset * 2, d[1]);
    g.closePath();
  }

  function renderGround() {
    OX = N * HW + 60; OY = 160;
    ground = makeCanvas(N * HW * 2 + 120, N * HH * 2 + 240);
    const g = ground.getContext('2d'), r = mulberry32(99);
    const col = (t, v) => {
      switch (t) {
        case GRASS: return `hsl(${92 + v * 16},${34 + v * 10}%,${32 + v * 7}%)`;
        case PATH: return `hsl(33,${30 + v * 8}%,${35 + v * 7}%)`;
        case SAND: return `hsl(44,${42 + v * 8}%,${60 + v * 7}%)`;
        case STONE: return `hsl(35,${5 + v * 4}%,${44 + v * 9}%)`;
      }
    };
    const isWater = (x, y) => inb(x, y) && tiles[y * N + x] === WATER;
    // Base land
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const t = tiles[y * N + x]; if (t === WATER) continue;
      const c = col(t, r()); g.fillStyle = c; g.strokeStyle = c; g.lineWidth = 1.5;
      diamondPath(g, x, y); g.fill(); g.stroke();
    }
    // Soft blobs to hide the grid
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const t = tiles[y * N + x]; if (t === WATER || t === STONE) continue;
      for (let k = 0; k < 3; k++) {
        const p = iso(x + r(), y + r());
        g.fillStyle = col(t, r());
        g.beginPath(); g.ellipse(p[0], p[1], 7 + r() * 8, 3.5 + r() * 4, 0, 0, Math.PI * 2); g.fill();
      }
    }
    // Details
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const t = tiles[y * N + x];
      if (t === GRASS) {
        g.strokeStyle = 'rgba(25,55,18,0.55)'; g.lineWidth = 1;
        for (let k = 0; k < 4; k++) {
          const p = iso(x + r(), y + r());
          g.beginPath(); g.moveTo(p[0] - 2, p[1] - 3); g.lineTo(p[0], p[1]); g.lineTo(p[0] + 2, p[1] - 4); g.stroke();
        }
        if (r() < 0.1) { const p = iso(x + r(), y + r()); g.fillStyle = r() < 0.5 ? '#f3e27a' : '#f0f0f0'; g.fillRect(p[0], p[1], 2, 2); }
      } else if (t === PATH) {
        for (let k = 0; k < 3; k++) { const p = iso(x + r(), y + r()); g.fillStyle = 'rgba(70,52,34,0.6)'; g.fillRect(p[0], p[1], 2, 1); }
      } else if (t === STONE) {
        g.strokeStyle = 'rgba(30,28,25,0.35)'; g.lineWidth = 1; diamondPath(g, x, y, 1); g.stroke();
        if (r() < 0.25) { g.fillStyle = 'rgba(70,100,50,0.5)'; const p = iso(x + r(), y + r()); g.beginPath(); g.ellipse(p[0], p[1], 5, 2.5, 0, 0, 7); g.fill(); }
      } else if (t === SAND) {
        for (let k = 0; k < 3; k++) { const p = iso(x + r(), y + r()); g.fillStyle = 'rgba(150,120,70,0.5)'; g.fillRect(p[0], p[1], 1, 1); }
      }
    }
    // Water last, so land blobs never cover it
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (!isWater(x, y)) continue;
      let shore = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (inb(x + dx, y + dy) && !isWater(x + dx, y + dy)) shore++;
      const c = `hsl(${200 + r() * 6},48%,${shore ? 34 : 26 + r() * 3}%)`;
      g.fillStyle = c; g.strokeStyle = c; g.lineWidth = 1.5; diamondPath(g, x, y); g.fill(); g.stroke();
    }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (!isWater(x, y)) continue;
      g.strokeStyle = 'rgba(15,35,30,0.55)'; g.lineWidth = 4;
      const a = iso(x, y), b = iso(x + 1, y), d = iso(x, y + 1);
      if (!isWater(x, y - 1)) { g.beginPath(); g.moveTo(a[0], a[1] + 2); g.lineTo(b[0], b[1] + 2); g.stroke(); }
      if (!isWater(x - 1, y)) { g.beginPath(); g.moveTo(a[0], a[1] + 2); g.lineTo(d[0], d[1] + 2); g.stroke(); }
      g.strokeStyle = 'rgba(190,225,240,0.25)'; g.lineWidth = 1;
      if (r() < 0.5) { const p = iso(x + r(), y + r()); g.beginPath(); g.moveTo(p[0] - 5, p[1]); g.lineTo(p[0] + 5, p[1]); g.stroke(); }
    }
  }

  // ---------- Drawing objects ----------
  function poly(g, pts, fill) {
    g.fillStyle = fill; g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath(); g.fill();
  }
  function glow(g, x, y, r, a) {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(255,170,70,${a})`); gr.addColorStop(1, 'rgba(255,120,40,0)');
    g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); g.restore();
  }
  function flame(g, x, y, s, ph) {
    const f = 1 + Math.sin(time * 14 + ph) * 0.15 + Math.sin(time * 23 + ph * 2) * 0.1;
    g.fillStyle = '#e8561a'; g.beginPath(); g.ellipse(x, y - 5 * s * f, 3.5 * s, 6 * s * f, 0, 0, 7); g.fill();
    g.fillStyle = '#ffc040'; g.beginPath(); g.ellipse(x, y - 3.5 * s * f, 2 * s, 3.8 * s * f, 0, 0, 7); g.fill();
  }

  function drawTree(g, o) {
    const [cx, cy] = iso(o.x + 0.5, o.y + 0.5), s = o.s;
    g.fillStyle = 'rgba(0,0,0,0.22)'; g.beginPath(); g.ellipse(cx + 4, cy + 2, 22 * s, 10 * s, 0, 0, 7); g.fill();
    g.fillStyle = '#5b3d24'; g.fillRect(cx - 4 * s, cy - 24 * s, 8 * s, 25 * s);
    g.fillStyle = '#432c19'; g.fillRect(cx, cy - 24 * s, 4 * s, 25 * s);
    if (o.pine) {
      const h = 22 + o.v * 6;
      const tiers = [['#24482a', 0, 26], ['#2d5a32', 1, 21], ['#3a6e3c', 2, 15]];
      tiers.forEach(([c, i, w]) => {
        const base = cy - 14 * s - i * 16 * s;
        poly(g, [[cx - w * s, base], [cx + w * s, base], [cx, base - h * s]], c);
      });
      poly(g, [[cx, cy - 62 * s], [cx + 15 * s, cy - 46 * s], [cx, cy - 46 * s]], 'rgba(0,0,0,0.15)');
    } else {
      const hue = 95 + o.v * 25;
      const c = (l) => `hsl(${hue},38%,${l}%)`;
      g.fillStyle = c(22); g.beginPath(); g.arc(cx, cy - 42 * s, 22 * s, 0, 7); g.fill();
      g.beginPath(); g.arc(cx - 12 * s, cy - 34 * s, 15 * s, 0, 7); g.fill();
      g.beginPath(); g.arc(cx + 13 * s, cy - 36 * s, 15 * s, 0, 7); g.fill();
      g.fillStyle = c(29); g.beginPath(); g.arc(cx - 5 * s, cy - 48 * s, 15 * s, 0, 7); g.fill();
      g.beginPath(); g.arc(cx + 8 * s, cy - 40 * s, 10 * s, 0, 7); g.fill();
      g.fillStyle = c(38); g.beginPath(); g.arc(cx - 9 * s, cy - 53 * s, 7 * s, 0, 7); g.fill();
    }
  }
  function drawRock(g, o) {
    const [cx, cy] = iso(o.x + 0.5, o.y + 0.5), s = o.s;
    g.fillStyle = 'rgba(0,0,0,0.2)'; g.beginPath(); g.ellipse(cx + 2, cy + 2, 14 * s, 6 * s, 0, 0, 7); g.fill();
    poly(g, [[cx - 13 * s, cy], [cx - 9 * s, cy - 11 * s], [cx + 2 * s, cy - 15 * s], [cx + 12 * s, cy - 8 * s], [cx + 13 * s, cy + 1]], '#7e7a74');
    poly(g, [[cx - 9 * s, cy - 11 * s], [cx + 2 * s, cy - 15 * s], [cx + 4 * s, cy - 6 * s], [cx - 4 * s, cy - 4 * s]], '#a29d95');
    poly(g, [[cx + 4 * s, cy - 6 * s], [cx + 12 * s, cy - 8 * s], [cx + 13 * s, cy + 1], [cx + 3 * s, cy + 1]], '#5f5b56');
  }
  function cryptGeom() {
    const h = 64;
    const T = iso(CRYPT.x, CRYPT.y), R = iso(CRYPT.x + 2, CRYPT.y), B = iso(CRYPT.x + 2, CRYPT.y + 2), L = iso(CRYPT.x, CRYPT.y + 2);
    return { h, T, R, B, L, apexY: T[1] - h - 56 };
  }
  function drawCrypt(g, o) {
    const { h, T, R, B, L } = cryptGeom();
    const up = (p, k = h) => [p[0], p[1] - k];
    const lf = (u, v) => [L[0] + (B[0] - L[0]) * u, L[1] + (B[1] - L[1]) * u - v * h];   // front-left face
    const rf = (u, v) => [B[0] + (R[0] - B[0]) * u, B[1] + (R[1] - B[1]) * u - v * h];   // front-right face
    const hl = hoverObj === o;
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(B[0] + 10, B[1] - 20, 80, 26, 0, 0, 7); g.fill();
    poly(g, [L, B, up(B), up(L)], hl ? '#9a948a' : '#8b857b');
    poly(g, [B, R, up(R), up(B)], hl ? '#78736b' : '#6a655e');
    // brick courses
    g.strokeStyle = 'rgba(35,30,26,0.35)'; g.lineWidth = 1;
    for (let k = 1; k < 6; k++) {
      const v = k / 6;
      g.beginPath(); g.moveTo(...lf(0, v)); g.lineTo(...lf(1, v)); g.lineTo(...rf(1, v)); g.stroke();
      for (let u = (k % 2) * 0.06 + 0.06; u < 1; u += 0.12) {
        g.beginPath(); g.moveTo(...lf(u, v)); g.lineTo(...lf(u, v - 1 / 6)); g.stroke();
        g.beginPath(); g.moveTo(...rf(u, v)); g.lineTo(...rf(u, v - 1 / 6)); g.stroke();
      }
    }
    // cornice + roof
    const Tt = up(T), Rt = up(R), Bt = up(B), Lt = up(L);
    poly(g, [Tt, Rt, Bt, Lt], '#a19b90');
    const C = [(Tt[0] + Bt[0]) / 2, (Tt[1] + Bt[1]) / 2 - 56];
    poly(g, [Lt, Tt, C], '#4e403b'); poly(g, [Tt, Rt, C], '#3c312d');
    poly(g, [Lt, Bt, C], '#6a5650'); poly(g, [Bt, Rt, C], '#4f413c');
    g.strokeStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.moveTo(...Bt); g.lineTo(...C); g.stroke();
    // moss at the base
    g.fillStyle = 'rgba(70,105,45,0.75)';
    [[0.1, 0.03], [0.35, 0.02], [0.95, 0.04]].forEach(([u, v]) => { const p = lf(u, v); g.beginPath(); g.ellipse(p[0], p[1], 10, 4, 0, 0, 7); g.fill(); });
    { const p = rf(0.6, 0.03); g.beginPath(); g.ellipse(p[0], p[1], 12, 4, 0, 0, 7); g.fill(); }
    // doorway
    const arch = (u0, u1, v0, va, k) => {
      const pts = [lf(u0, 0)], uc = (u0 + u1) / 2, uw = (u1 - u0) / 2;
      for (let i = 0; i <= 12; i++) { const a = Math.PI * (1 - i / 12); pts.push(lf(uc + uw * Math.cos(a), v0 + va * Math.sin(a))); }
      pts.push(lf(u1, 0));
      return pts;
    };
    poly(g, arch(0.53, 0.87, 0.5, 0.26), '#b3ada2');
    poly(g, arch(0.57, 0.83, 0.47, 0.22), '#0b0d0b');
    const dc = lf(0.7, 0.12);
    const gg = g.createRadialGradient(dc[0], dc[1], 0, dc[0], dc[1], 26);
    gg.addColorStop(0, 'rgba(80,220,120,0.35)'); gg.addColorStop(1, 'rgba(80,220,120,0)');
    g.fillStyle = gg; g.fillRect(dc[0] - 26, dc[1] - 26, 52, 52);
    g.strokeStyle = 'rgba(120,120,110,0.6)'; g.lineWidth = 2;
    for (let k = 0; k < 3; k++) { const v = 0.04 + k * 0.08, w = 0.02 * k; g.beginPath(); g.moveTo(...lf(0.59 + w, v)); g.lineTo(...lf(0.81 - w, v)); g.stroke(); }
    // keystone skull
    const sk = lf(0.7, 0.82);
    g.fillStyle = '#e4dcc4'; g.beginPath(); g.arc(sk[0], sk[1], 5, 0, 7); g.fill(); g.fillRect(sk[0] - 3, sk[1] + 2, 6, 4);
    g.fillStyle = '#1a1512'; g.fillRect(sk[0] - 3, sk[1] - 1, 2, 2); g.fillRect(sk[0] + 1, sk[1] - 1, 2, 2);
    // torches
    [0.45, 0.95].forEach((u, i) => {
      const p = lf(u, 0.55);
      g.fillStyle = '#3a2a1c'; g.fillRect(p[0] - 1.5, p[1] - 2, 3, 10);
      flame(g, p[0], p[1] - 1, 1, i * 2);
      glow(g, p[0], p[1] - 6, 34, 0.35 + Math.sin(time * 9 + i) * 0.05);
    });
  }
  // ---------- Brackenford (walled town) ----------
  const P3 = (x, y, z) => { const p = iso(x, y); return [p[0], p[1] - z]; };
  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16), f = c => clamp(Math.round(c * k), 0, 255);
    return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
  }
  function box(g, x0, y0, x1, y1, h, col, hl) {
    const k = hl ? 1.12 : 1;
    poly(g, [P3(x0, y1, 0), P3(x1, y1, 0), P3(x1, y1, h), P3(x0, y1, h)], shade(col, 0.92 * k));   // front-left face
    poly(g, [P3(x1, y1, 0), P3(x1, y0, 0), P3(x1, y0, h), P3(x1, y1, h)], shade(col, 0.72 * k));   // front-right face
    poly(g, [P3(x0, y0, h), P3(x1, y0, h), P3(x1, y1, h), P3(x0, y1, h)], shade(col, 1.08 * k));   // top
  }
  function wall(g, x0, y0, x1, y1, h, hl) {
    box(g, x0, y0, x1, y1, h, '#8e877c', hl);
    // crenellations along the longer side
    const alongX = x1 - x0 > y1 - y0, len = alongX ? x1 - x0 : y1 - y0, n = Math.max(1, Math.round(len / 0.32));
    for (let i = 0; i < n; i += 2) {
      const a = i / n, b = (i + 1) / n;
      if (alongX) box(g, x0 + len * a, y0, x0 + len * b, y1, h + 5, '#8e877c', hl);
      else box(g, x0, y0 + len * a, x1, y0 + len * b, h + 5, '#8e877c', hl);
    }
  }
  function house(g, x0, y0, x1, y1, h, roofCol, hl) {
    box(g, x0, y0, x1, y1, h, '#d8c8a4', hl);
    // timber beams + windows on the front faces
    g.strokeStyle = '#5a3c26'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(...P3(x0, y1, h * 0.5)); g.lineTo(...P3(x1, y1, h * 0.5)); g.lineTo(...P3(x1, y0, h * 0.5)); g.stroke();
    g.beginPath(); g.moveTo(...P3(x1, y1, 0)); g.lineTo(...P3(x1, y1, h)); g.stroke();
    const win = (p) => { g.fillStyle = '#2e3a46'; g.fillRect(p[0] - 2, p[1] - 3, 4, 4); g.fillStyle = '#ffd870'; g.fillRect(p[0] - 1, p[1] - 2, 1, 1); };
    win(P3((x0 + x1) / 2, y1, h * 0.75)); win(P3(x1, (y0 + y1) / 2, h * 0.75));
    g.fillStyle = '#4a3020'; { const p = P3(x0 + (x1 - x0) * 0.3, y1, 0); g.fillRect(p[0] - 2, p[1] - 8, 4, 8); }
    // gable roof, ridge along x
    const ym = (y0 + y1) / 2, rh = (y1 - y0) * 16 + 6, o = 0.08;
    poly(g, [P3(x0 - o, y0 - o, h), P3(x1 + o, y0 - o, h), P3(x1 + o, ym, h + rh), P3(x0 - o, ym, h + rh)], shade(roofCol, 0.7));
    poly(g, [P3(x0 - o, y1 + o, h), P3(x1 + o, y1 + o, h), P3(x1 + o, ym, h + rh), P3(x0 - o, ym, h + rh)], shade(roofCol, hl ? 1.1 : 1));
    poly(g, [P3(x1, y0, h), P3(x1, y1, h), P3(x1, ym, h + rh)], '#c8b894');
    g.strokeStyle = shade(roofCol, 0.5); g.lineWidth = 1; g.beginPath(); g.moveTo(...P3(x0 - o, ym, h + rh)); g.lineTo(...P3(x1 + o, ym, h + rh)); g.stroke();
  }
  function drawTown(g, o) {
    const x0 = TOWN.x, y0 = TOWN.y, x1 = x0 + 3, y1 = y0 + 3, hl = hoverObj === o, t = 0.22, h = 20;
    g.fillStyle = 'rgba(0,0,0,0.22)'; { const c = iso(x0 + 1.5, y0 + 1.5); g.beginPath(); g.ellipse(c[0] + 8, c[1] + 6, 110, 52, 0, 0, 7); g.fill(); }
    // back walls and towers
    wall(g, x0, y0, x1, y0 + t, h, hl); wall(g, x0, y0, x0 + t, y1, h, hl);
    box(g, x0 - 0.1, y0 - 0.1, x0 + 0.35, y0 + 0.35, 32, '#7e776c', hl);
    // houses, back to front
    house(g, x0 + 0.35, y0 + 0.4, x0 + 1.35, y0 + 1.15, 16, '#a8483a', hl);
    house(g, x0 + 1.6, y0 + 0.35, x0 + 2.7, y0 + 1.2, 20, '#6a4a8a', hl);
    house(g, x0 + 0.4, y0 + 1.55, x0 + 1.2, y0 + 2.45, 15, '#a8483a', hl);
    // little square with the well
    { const c = P3(x0 + 1.75, y0 + 1.9, 0); g.fillStyle = '#6c6860'; g.beginPath(); g.ellipse(c[0], c[1], 5, 2.5, 0, 0, 7); g.fill(); g.fillStyle = '#3a5a78'; g.beginPath(); g.ellipse(c[0], c[1] - 1, 3, 1.4, 0, 0, 7); g.fill(); }
    house(g, x0 + 2.05, y0 + 1.55, x0 + 2.7, y0 + 2.5, 17, '#8a6a3a', hl);
    box(g, x1 - 0.35, y0 - 0.1, x1 + 0.1, y0 + 0.35, 32, '#7e776c', hl);
    box(g, x0 - 0.1, y1 - 0.35, x0 + 0.35, y1 + 0.1, 32, '#7e776c', hl);
    // front walls with the gatehouse
    wall(g, x1 - t, y0, x1, y1, h, hl);
    wall(g, x0, y1 - t, x0 + 1.15, y1, h, hl);
    wall(g, x0 + 1.85, y1 - t, x1, y1, h, hl);
    box(g, x0 + 1.15, y1 - 0.35, x0 + 1.85, y1 + 0.05, 30, '#857e73', hl);
    const arch = []; for (let i = 0; i <= 10; i++) { const a = Math.PI * i / 10; arch.push(P3(x0 + 1.5 - Math.cos(a) * 0.2, y1 + 0.05, 12 + Math.sin(a) * 6)); }
    poly(g, [P3(x0 + 1.3, y1 + 0.05, 0), ...arch, P3(x0 + 1.7, y1 + 0.05, 0)], '#1a140e');
    // banners
    [[x0 + 1.25, '#2c4a80'], [x0 + 1.75, '#2c4a80']].forEach(([bx, c]) => { const p = P3(bx, y1 + 0.05, 26); g.fillStyle = c; g.fillRect(p[0] - 2, p[1], 4, 10); g.fillStyle = '#e8c050'; g.fillRect(p[0] - 2, p[1] + 3, 4, 1); });
    box(g, x1 - 0.35, y1 - 0.35, x1 + 0.1, y1 + 0.1, 34, '#7e776c', hl);
    // flag on the front tower
    { const p = P3(x1 - 0.12, y1 - 0.12, 34); g.fillStyle = '#3a2a1c'; g.fillRect(p[0], p[1] - 16, 1.5, 16);
      const w = Math.sin(time * 4) * 2; poly(g, [[p[0] + 1.5, p[1] - 16], [p[0] + 13, p[1] - 13 + w], [p[0] + 1.5, p[1] - 10]], '#b02828'); }
  }
  function drawCamp(g, o) {
    const [cx, cy] = iso(o.x + 0.5, o.y + 0.5);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.28; g.fillStyle = i % 2 ? '#7a756e' : '#928c84'; g.beginPath(); g.ellipse(cx + Math.cos(a) * 13, cy + Math.sin(a) * 6.5, 4, 2.8, 0, 0, 7); g.fill(); }
    g.strokeStyle = '#5b3d24'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(cx - 9, cy + 3); g.lineTo(cx + 9, cy - 3); g.stroke();
    g.beginPath(); g.moveTo(cx - 9, cy - 3); g.lineTo(cx + 9, cy + 3); g.stroke();
    flame(g, cx - 3, cy, 1.4, 0); flame(g, cx + 3, cy + 1, 1.2, 1.7); flame(g, cx, cy - 1, 1.8, 3.1);
    glow(g, cx, cy - 8, 70, 0.28 + Math.sin(time * 7) * 0.04);
  }
  function drawSign(g, o) {
    const [cx, cy] = iso(o.x + 0.5, o.y + 0.5);
    g.fillStyle = 'rgba(0,0,0,0.2)'; g.beginPath(); g.ellipse(cx + 3, cy + 1, 9, 4, 0, 0, 7); g.fill();
    g.fillStyle = '#5b3d24'; g.fillRect(cx - 2, cy - 30, 4, 30);
    g.fillStyle = hoverObj === o ? '#a8865a' : '#8e6e46'; g.fillRect(cx - 14, cy - 34, 28, 13);
    g.fillStyle = '#5b3d24'; g.fillRect(cx - 14, cy - 22, 28, 1);
    g.fillStyle = '#3a2818'; g.fillRect(cx - 10, cy - 30, 14, 1); g.fillRect(cx - 10, cy - 27, 20, 1); g.fillRect(cx - 10, cy - 24, 9, 1);
  }
  function drawPlayer(g) {
    const [cx, cy] = iso(pl.x, pl.y);
    g.fillStyle = 'rgba(0,0,0,0.28)'; g.beginPath(); g.ellipse(cx, cy, 11, 5, 0, 0, 7); g.fill();
    const f = pl.moving ? 1 + (Math.floor(pl.anim * 8) & 1) : 0;
    g.save(); g.imageSmoothingEnabled = false;
    g.translate(cx, cy - 46 + (pl.moving ? -Math.abs(Math.sin(pl.anim * 8 * Math.PI / 2)) * 2 : 0));
    if (pl.flip) { g.scale(-1, 1); }
    g.drawImage(heroFrames[f], -16, 0, 32, 48);
    g.restore();
  }

  // ---------- Movement ----------
  function findPath(sx, sy, tx, ty) {
    if (!free(tx, ty)) return null;
    const prev = new Int32Array(N * N).fill(-1), start = sy * N + sx, goal = ty * N + tx;
    const q = [start]; prev[start] = start;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    for (let qi = 0; qi < q.length; qi++) {
      const cur = q[qi]; if (cur === goal) break;
      const cx = cur % N, cy = (cur / N) | 0;
      for (const [dx, dy] of dirs) {
        const nx = cx + dx, ny = cy + dy;
        if (!free(nx, ny)) continue;
        if (dx && dy && (!free(cx + dx, cy) || !free(cx, cy + dy))) continue;
        const ni = ny * N + nx; if (prev[ni] !== -1) continue;
        prev[ni] = cur; q.push(ni);
      }
    }
    if (prev[goal] === -1) return null;
    const out = [];
    for (let c = goal; c !== start; c = prev[c]) out.push([c % N, (c / N) | 0]);
    return out.reverse();
  }
  function walkTo(tx, ty, onArrive) {
    const sx = Math.floor(pl.x), sy = Math.floor(pl.y);
    if (sx === tx && sy === ty) { pl.path = [[tx, ty]]; pl.onArrive = onArrive || null; return true; }
    const p = findPath(sx, sy, tx, ty);
    if (!p) return false;
    pl.path = p; pl.onArrive = onArrive || null;
    return true;
  }

  function screenToGround(mx, my, cw, ch) { return [mx - Math.round(cw / 2 - cam.x), my - Math.round(ch / 2 - cam.y)]; }
  function groundToTile(gx, gy) {
    const a = (gx - OX) / HW, b = (gy - OY) / HH;
    return [Math.floor((a + b) / 2), Math.floor((b - a) / 2)];
  }
  function objAt(gx, gy) {
    const c = cryptGeom();
    const crypt = objs[0];
    if (gx > c.L[0] && gx < c.R[0] && gy > c.apexY && gy < c.B[1]) return crypt;
    const a = iso(TOWN.x, TOWN.y + 3), b = iso(TOWN.x + 3, TOWN.y), top = iso(TOWN.x, TOWN.y)[1] - 50, bot = iso(TOWN.x + 3, TOWN.y + 3)[1] + 4;
    if (gx > a[0] - 8 && gx < b[0] + 8 && gy > top && gy < bot) return objs[1];
    for (const o of objs) {
      if (o.type !== 'sign' && o.type !== 'camp') continue;
      const [cx, cy] = iso(o.x + 0.5, o.y + 0.5);
      if (Math.abs(gx - cx) < 16 && gy > cy - 36 && gy < cy + 6) return o;
    }
    return null;
  }

  function update(dt, input, cw, ch) {
    time += dt;
    if (input) {
      const [gx, gy] = screenToGround(input.mx, input.my, cw, ch);
      hoverObj = objAt(gx, gy);
      const [tx, ty] = groundToTile(gx, gy);
      hoverTile = inb(tx, ty) ? [tx, ty] : null;
      for (const c of input.clicks) {
        const [cgx, cgy] = screenToGround(c.x, c.y, cw, ch);
        const o = objAt(cgx, cgy);
        if (o && o.type === 'crypt') {
          if (walkTo(CRYPT.ax, CRYPT.ay, () => Game.enterDungeon())) marker = { x: CRYPT.ax, y: CRYPT.ay, t: 0 };
        } else if (o && o.type === 'town') {
          if (walkTo(TOWN.ax, TOWN.ay, () => Game.enterTown())) marker = { x: TOWN.ax, y: TOWN.ay, t: 0 };
        } else {
          const [ctx_, cty] = groundToTile(cgx, cgy);
          if (inb(ctx_, cty) && walkTo(ctx_, cty)) marker = { x: ctx_, y: cty, t: 0 };
        }
      }
    }
    // follow path
    pl.moving = false;
    if (pl.path.length) {
      const [tx, ty] = pl.path[0];
      const gx = tx + 0.5, gy = ty + 0.5, dx = gx - pl.x, dy = gy - pl.y, d = Math.hypot(dx, dy);
      const sp = 3.4 * dt;
      if (Math.abs(dx - dy) > 0.01) pl.flip = (dx - dy) < 0;   // screen-x direction
      if (d <= sp) {
        pl.x = gx; pl.y = gy; pl.path.shift();
        if (!pl.path.length && pl.onArrive) { const f = pl.onArrive; pl.onArrive = null; f(); }
      } else { pl.x += dx / d * sp; pl.y += dy / d * sp; }
      pl.moving = true; pl.anim += dt;
    }
    if (marker) { marker.t += dt; if (marker.t > 0.8) marker = null; }
    const [px, py] = iso(pl.x, pl.y);
    if (cam.snap) { cam.x = px; cam.y = py - 30; cam.snap = false; }
    cam.x = lerp(cam.x, px, Math.min(1, dt * 5)); cam.y = lerp(cam.y, py - 30, Math.min(1, dt * 5));
  }

  function render(ctx, cw, ch) {
    ctx.fillStyle = '#1b2a1b'; ctx.fillRect(0, 0, cw, ch);
    const ox = Math.round(cw / 2 - cam.x), oy = Math.round(ch / 2 - cam.y);
    ctx.drawImage(ground, ox, oy);
    ctx.save(); ctx.translate(ox, oy);
    // water sparkles
    for (const s of sparkles) {
      const a = Math.sin(time * s.sp + s.ph); if (a < 0.6) continue;
      const [x, y] = iso(s.x, s.y);
      ctx.fillStyle = `rgba(220,240,255,${(a - 0.6) * 1.6})`; ctx.fillRect(x - 3, y, 6, 1);
    }
    if (hoverTile && !hoverObj) {
      ctx.strokeStyle = free(...hoverTile) ? 'rgba(255,255,255,0.45)' : 'rgba(255,90,70,0.45)'; ctx.lineWidth = 1.5;
      diamondPath(ctx, hoverTile[0], hoverTile[1], 1); ctx.stroke();
    }
    if (marker) {
      const k = 1 - marker.t / 0.8;
      ctx.strokeStyle = `rgba(255,220,90,${k})`; ctx.lineWidth = 2; diamondPath(ctx, marker.x, marker.y, (1 - k) * 6); ctx.stroke();
    }
    const vx0 = -ox - 120, vx1 = -ox + cw + 120, vy0 = -oy - 60, vy1 = -oy + ch + 160;
    const list = objs.filter(o => { const [x, y] = iso(o.x + 0.5, o.y + 0.5); return o.type === 'crypt' || o.type === 'town' || (x > vx0 && x < vx1 && y > vy0 && y < vy1); });
    list.push({ type: 'player', depth: pl.x + pl.y });
    list.sort((a, b) => a.depth - b.depth);
    for (const o of list) {
      if (o.type === 'tree') drawTree(ctx, o);
      else if (o.type === 'rock') drawRock(ctx, o);
      else if (o.type === 'crypt') drawCrypt(ctx, o);
      else if (o.type === 'camp') drawCamp(ctx, o);
      else if (o.type === 'town') drawTown(ctx, o);
      else if (o.type === 'sign') drawSign(ctx, o);
      else if (o.type === 'player') drawPlayer(ctx);
    }
    ctx.restore();

    // hover label
    if (hoverObj) {
      const mx = Game.input.mx, my = Game.input.my;
      ctx.font = 'bold 15px Georgia, serif';
      const w = Math.max(ctx.measureText(hoverObj.label).width, (ctx.font = '13px Georgia, serif', ctx.measureText(hoverObj.hint).width)) + 20;
      ctx.fillStyle = 'rgba(15,12,10,0.85)'; ctx.fillRect(mx + 14, my + 10, w, 42);
      ctx.strokeStyle = '#8a6d3b'; ctx.strokeRect(mx + 14.5, my + 10.5, w - 1, 41);
      ctx.fillStyle = '#e8cf8a'; ctx.font = 'bold 15px Georgia, serif'; ctx.fillText(hoverObj.label, mx + 24, my + 28);
      ctx.fillStyle = '#c8c0b0'; ctx.font = '13px Georgia, serif'; ctx.fillText(hoverObj.hint, mx + 24, my + 45);
      Game.canvas.style.cursor = hoverObj.type === 'crypt' || hoverObj.type === 'town' ? 'pointer' : 'default';
    } else Game.canvas.style.cursor = 'default';

    // HUD
    Game.drawPanel(ctx, 16, 16, 330, 54);
    ctx.fillStyle = '#e8cf8a'; ctx.font = 'bold 17px Georgia, serif'; ctx.fillText('Greenwatch Vale', 30, 39);
    ctx.fillStyle = '#b8b0a0'; ctx.font = '13px Georgia, serif'; ctx.fillText(Game.touch.on ? 'Tap to walk. Tap the town or the Labyrinth to go in.' : 'Click to walk. Click the town or the Labyrinth to go in.', 30, 58);
    Game.drawStats(ctx, cw, ch);
    Game.drawQuests(ctx, cw, ch);
  }

  function placeAtCrypt() { pl.x = CRYPT.ax + 0.5; pl.y = CRYPT.ay + 1.5; pl.path = []; pl.onArrive = null; cam.snap = true; }
  function placeAtTown() { pl.x = TOWN.ax + 0.5; pl.y = TOWN.ay + 1.5; pl.path = []; pl.onArrive = null; cam.snap = true; }
  function placeAtCamp() { pl.x = CAMP.x + 1.5; pl.y = CAMP.y - 0.5; pl.path = []; pl.onArrive = null; cam.snap = true; }

  build();
  return { update, render, placeAtCrypt, placeAtCamp, placeAtTown, _pl: pl };
})();
