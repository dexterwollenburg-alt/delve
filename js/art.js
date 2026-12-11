'use strict';
// All art is generated in code: 64x64 dungeon textures and small pixel-art sprites.
const Art = (() => {
  const T = 64, SS = 2;   // SS: sprite pixels per layout unit

  // Tileable value noise (period = 64 px).
  function vnoise(x, y, cell, seed) {
    const per = T / cell, gx = x / cell, gy = y / cell;
    const x0 = Math.floor(gx), y0 = Math.floor(gy);
    const sx = smooth(gx - x0), sy = smooth(gy - y0);
    const h = (i, j) => hash2(((i % per) + per) % per, ((j % per) + per) % per, seed);
    return lerp(lerp(h(x0, y0), h(x0 + 1, y0), sx), lerp(h(x0, y0 + 1), h(x0 + 1, y0 + 1), sx), sy);
  }
  function gen(fn) {
    const t = new Uint32Array(T * T);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const c = fn(x, y); t[y * T + x] = rgb(c[0], c[1], c[2]); }
    return t;
  }
  const mix = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

  function brickColor(x, y, seed, base = [100, 90, 82], mortar = [38, 34, 32]) {
    const row = y >> 4, off = (row & 1) << 4, xx = (x + off) & 63, col = xx >> 5, lx = xx & 31, ly = y & 15;
    const n = hash2(x, y, seed + 7) * 0.18 - 0.09;
    if (lx === 0 || ly === 0) return [mortar[0] + n * 40, mortar[1] + n * 40, mortar[2] + n * 40];
    let k = 1 + hash2(col, row, seed) * 0.3 - 0.15 + n;
    if (ly === 1) k += 0.2; if (lx === 1) k += 0.1; if (ly === 15) k -= 0.22; if (lx === 31) k -= 0.14;
    if (hash2(x >> 1, y >> 1, seed + 11) > 0.94) k -= 0.18;
    k += vnoise(x, y, 8, seed + 3) * 0.16 - 0.08;
    return [base[0] * k, base[1] * k, base[2] * k];
  }

  const wall = gen((x, y) => brickColor(x, y, 1));
  const moss = gen((x, y) => {
    let c = brickColor(x, y, 2);
    const m = vnoise(x, y, 16, 5) * 0.7 + vnoise(x, y, 4, 6) * 0.3 + (y / 64) * 0.45 - 0.62;
    if (m > 0) c = mix(c, [48 + hash2(x, y, 9) * 30, 88 + hash2(x, y, 9) * 30, 38], Math.min(1, m * 4));
    return c;
  });
  const floor = gen((x, y) => {
    const ty = y >> 5, off = (ty & 1) << 4, xx = (x + off) & 63, tx = xx >> 5, lx = xx & 31, ly = y & 31;
    if (lx === 0 || ly === 0) return [24, 22, 20];
    let k = 0.9 + hash2(tx, ty, 22) * 0.25 + hash2(x, y, 21) * 0.18 - 0.09 + vnoise(x, y, 8, 23) * 0.24 - 0.12;
    if (ly === 1) k += 0.12; if (lx === 1) k += 0.06; if (ly === 31) k -= 0.15; if (lx === 31) k -= 0.1;
    return [74 * k, 68 * k, 60 * k];
  });
  const ceil = gen((x, y) => {
    const k = 0.55 + vnoise(x, y, 16, 31) * 0.35 + vnoise(x, y, 4, 32) * 0.2 + hash2(x, y, 33) * 0.08;
    if ((y & 31) < 4) { const w = 0.8 + hash2(x >> 2, y, 34) * 0.2 - ((y & 31) === 3 ? 0.25 : 0); return [62 * w, 44 * w, 30 * w]; }
    return [46 * k, 42 * k, 40 * k];
  });

  // Stairs down: an arch with steps descending into green-lit dark.
  const exit = gen((x, y) => {
    const dx = x - 31.5, cy = 26;
    const inArch = y >= cy ? Math.abs(dx) < 17 : dx * dx + (y - cy) * (y - cy) < 17 * 17;
    const inRing = y >= cy ? Math.abs(dx) < 22 : dx * dx + (y - cy) * (y - cy) < 22 * 22;
    if (inArch) {
      if (y >= 42) {
        const s = 63 - y, step = (s / 5) | 0, edge = s % 5 === 4;
        const k = Math.max(0.08, 0.8 - step * 0.18) * (edge ? 1.5 : 1);
        return [72 * k, 66 * k + 6, 58 * k];
      }
      const g = Math.max(0, 1 - (42 - y) / 26);
      return [6, 12 + 34 * g, 10 + 8 * g];
    }
    if (inRing) {
      const seg = y >= cy ? (y >> 3) + 40 : Math.floor((Math.atan2(y - cy, dx) + Math.PI) * 3);
      const rr = Math.hypot(dx, y - cy);
      const seam = y >= cy ? (y & 7) === 0 : Math.abs(((Math.atan2(y - cy, dx) + Math.PI) * 3) % 1) < 0.08;
      if (seam || (y < cy && rr > 21.2)) return [40, 36, 33];
      const k = 0.95 + hash2(seg, 1, 41) * 0.25 + hash2(x, y, 42) * 0.12;
      return [124 * k, 116 * k, 102 * k];
    }
    return brickColor(x, y, 5);
  });
  // Glowing rune on the keystone.
  [[31, 1], [32, 1], [31, 2], [30, 3], [33, 3], [31, 4], [32, 4], [31, 5], [32, 5]].forEach(([x, y]) => { exit[y * T + x] = rgb(120, 255, 150); });

  // Ladder up with daylight falling on it.
  const entrance = gen((x, y) => {
    let c = brickColor(x, y, 9);
    if (x >= 13 && x < 51) {
      const edgeFade = Math.min(1, Math.min(x - 13, 50 - x) / 6);
      c = mix(c, [255, 236, 180], Math.max(0, 1 - y / 46) * 0.6 * edgeFade);
    }
    const railL = x >= 19 && x <= 21, railR = x >= 42 && x <= 44, rung = x > 21 && x < 42 && y % 9 < 2;
    if (railL || railR || rung) {
      const k = 0.9 + hash2(x, y, 51) * 0.2 + Math.max(0, 1 - y / 40) * 0.5;
      c = [110 * k, 74 * k, 42 * k];
      if (x === 19 || x === 42) c = c.map(v => v * 1.25);
      if (rung && y % 9 === 1) c = c.map(v => v * 0.65);
    }
    return c;
  });

  // ---------- Sprite finishing ----------
  // Every hand-painted sprite goes through this: a dark outline taken from its own edge colours, light from above
  // and shade below (so the shapes read as solid in the gloom), and a fine grain like the wall textures.
  // Colours listed as glow (eyes, flames, runes) are marked with alpha 250: the renderer draws those unfogged.
  const GLOWS = ['#ff6a2a', '#ff3a2a', '#ff4030', '#d8e8a0', '#9cf0d0', '#c8f0a0', '#ffe040', '#ffb030', '#ff6a18', '#fff0a0', '#e05a18', '#7af0ff', '#3ab0c8'];
  const hexKey = h => parseInt(h.slice(1), 16);
  function finish(f, glow, opt) {
    opt = opt || {};
    const g = f.canvas.getContext('2d'), w = f.w, h = f.h, N = w * h, im = g.getImageData(0, 0, w, h), d = im.data, src = new Uint8ClampedArray(d);
    const gs = new Set((glow || []).map(hexKey));
    const op = new Uint8Array(N), gl = new Uint8Array(N);
    for (let i = 0; i < N; i++) { op[i] = src[i * 4 + 3] > 128 ? 1 : 0; if (op[i] && gs.has((src[i * 4] << 16) | (src[i * 4 + 1] << 8) | src[i * 4 + 2])) gl[i] = 1; }
    // each painted part (a run of similar colour) is treated as a rounded lump: distance to its edge gives a height,
    // the height's slope gives a surface normal, and the normal is lit from the upper left
    const split = opt.split || 54, R = opt.round || Math.max(2, w / 16);
    const differs = (i, j) => !op[j] || Math.abs(src[i * 4] - src[j * 4]) + Math.abs(src[i * 4 + 1] - src[j * 4 + 1]) + Math.abs(src[i * 4 + 2] - src[j * 4 + 2]) > split;
    const dist = new Float32Array(N).fill(R);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (!op[i]) { dist[i] = 0; continue; }
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || differs(i, i - 1) || differs(i, i + 1) || differs(i, i - w) || differs(i, i + w)) dist[i] = 0.5;
    }
    for (let y = 1; y < h; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (op[i]) dist[i] = Math.min(dist[i], dist[i - 1] + 1, dist[i - w] + 1, dist[i - w - 1] + 1.41, dist[i - w + 1] + 1.41); }
    for (let y = h - 2; y >= 0; y--) for (let x = w - 2; x > 0; x--) { const i = y * w + x; if (op[i]) dist[i] = Math.min(dist[i], dist[i + 1] + 1, dist[i + w] + 1, dist[i + w + 1] + 1.41, dist[i + w - 1] + 1.41); }
    const ht = new Float32Array(N);
    for (let i = 0; i < N; i++) { const t = Math.min(1, dist[i] / R); ht[i] = op[i] ? Math.sqrt(1 - (1 - t) * (1 - t)) : 0; }
    const Lx = -0.48, Ly = -0.68, Lz = 0.56, K = opt.bump != null ? opt.bump : 1.3;
    const H = (x, y) => x < 0 || y < 0 || x >= w || y >= h ? 0 : ht[y * w + x];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, o = i * 4;
      if (op[i]) {
        if (gl[i]) { d[o + 3] = 250; continue; }
        const nx = -(H(x + 1, y) - H(x - 1, y)) * K, ny = -(H(x, y + 1) - H(x, y - 1)) * K, nl = Math.hypot(nx, ny, 1);
        const lam = Math.max(0, (nx * Lx + ny * Ly + Lz) / nl);
        let k = 0.6 + 0.72 * lam + (lam > 0.9 ? 0.1 : 0);
        k *= 1.05 - (y / h) * 0.12;
        k += (hash2(x, y, 77 + w) - 0.5) * (opt.grain != null ? opt.grain : 0.07);
        d[o] = src[o] * k; d[o + 1] = src[o + 1] * k; d[o + 2] = src[o + 2] * k;
      } else if (opt.outline !== false) {
        let best = -1;
        for (const j of [y > 0 ? i - w : -1, y < h - 1 ? i + w : -1, x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1]) if (j >= 0 && op[j] && !gl[j]) { best = j; break; }
        if (best < 0) continue;
        const b2 = best * 4;
        d[o] = src[b2] * 0.24 + 6; d[o + 1] = src[b2 + 1] * 0.22 + 5; d[o + 2] = src[b2 + 2] * 0.22 + 5; d[o + 3] = 255;
      }
    }
    g.putImageData(im, 0, 0);
    return { w, h, data: new Uint32Array(im.data.buffer.slice(0)), canvas: f.canvas };
  }
  const finSet = (set, glow, opt) => { for (const k in set) set[k] = Array.isArray(set[k]) ? set[k].map(f => finish(f, glow, opt)) : finish(set[k], glow, opt); return set; };

  // ---------- Monster sprites ----------
  const BONE = '#ddd5bb', BSH = '#a69d83', VOID = '#1c1714', EYE = '#ff6a2a', CLUB = '#6e4a2a', CLUBD = '#45301b', IRON = '#7c7f86';
  function skeleton(o) {
    const p = new Painter(32, 32, SS), b = o.bob || 0, x = o.lean || 0, hip = 22 + b;
    const leg = (lx, raise) => { const bot = 31 - raise; p.rect(lx, hip, 2, bot - hip, BONE); p.px(lx + 1, hip + 4, BSH); p.px(lx, hip + 5, BSH); p.rect(lx - 1, bot, 3, 1, BSH); };
    leg(12 + x, o.legL || 0); leg(18 + x, o.legR || 0);
    p.rect(12 + x, hip - 2, 8, 2, BONE); p.rect(13 + x, hip - 1, 6, 1, BSH);
    p.rect(15 + x, 12 + b, 2, 9, BSH);
    for (let i = 0; i < 4; i++) { p.rect(12 + x, 13 + b + i * 2, 8, 1, BONE); p.px(12 + x, 13 + b + i * 2, BSH); p.px(19 + x, 13 + b + i * 2, BSH); }
    p.rect(10 + x, 11 + b, 12, 2, BONE);
    p.rect(9 + x, 12 + b, 2, 8, BONE); p.rect(8 + x, 20 + b, 3, 2, BSH);
    p.ellipse(16 + x, 6 + b, 4.6, 4.4, BONE); p.rect(18 + x, 7 + b, 2, 3, BSH);
    p.rect(13 + x, 5 + b, 2, 2, VOID); p.rect(17 + x, 5 + b, 2, 2, VOID); p.px(13 + x, 6 + b, EYE); p.px(18 + x, 6 + b, EYE);
    p.px(16 + x, 8 + b, VOID); p.rect(14 + x, 10 + b, 4, 1, BONE); p.px(15 + x, 10 + b, VOID); p.px(17 + x, 10 + b, VOID);
    p.ellipse(14.4 + x, 3.6 + b, 1.7, 1, '#f6f0de');                                        // skull shine
    p.line(17.6 + x, 2 + b, 18.6 + x, 4.4 + b, BSH, 0.5); p.line(18.6 + x, 4.4 + b, 18 + x, 5 + b, BSH, 0.5);   // crack
    for (let i = 0; i < 4; i++) p.rect(12.4 + x, 13.5 + b + i * 2, 7.2, 0.5, BSH);              // rib undersides
    p.dot(13.6 + x, hip - 1.5, VOID); p.dot(18 + x, hip - 1.5, VOID);
    if (o.arm === 'up') {
      p.rect(21 + x, 3 + b, 2, 10, BONE); p.rect(21 + x, 0, 3, 5, CLUB); p.rect(20 + x, 0, 5, 2, CLUBD); p.px(22 + x, 1, IRON);
    } else if (o.arm === 'mid') {
      p.rect(21 + x, 9 + b, 2, 5, BONE); p.rect(22 + x, 8 + b, 3, 2, BONE);
      p.line(24 + x, 8 + b, 28 + x, 3 + b, CLUB, 2); p.rect(26 + x, 0 + b, 5, 5, CLUB); p.rect(26 + x, 0 + b, 5, 1, CLUBD); p.px(28 + x, 2 + b, IRON);
    } else if (o.arm === 'follow') {
      p.rect(14 + x, 15 + b, 8, 2, BONE);
      p.line(15 + x, 17 + b, 7 + x, 26, CLUB, 3);
      p.rect(1 + x, 26, 8, 5, CLUB); p.rect(1 + x, 26, 8, 1, CLUBD); p.px(3 + x, 28, IRON); p.px(7 + x, 29, IRON);
    } else if (o.arm === 'swing') {
      p.rect(17 + x, 13 + b, 6, 2, BONE);
      p.line(19 + x, 16 + b, 8 + x, 24 + b, CLUB, 3);
      p.rect(2 + x, 22 + b, 8, 6, CLUB); p.rect(2 + x, 22 + b, 8, 1, CLUBD); p.px(4 + x, 25 + b, IRON); p.px(8 + x, 24 + b, IRON);
    } else {
      p.rect(21 + x, 12 + b, 2, 8, BONE); p.rect(21 + x, 19 + b, 3, 4, CLUB);
      p.rect(20 + x, 23 + b, 5, 6, CLUB); p.rect(24 + x, 23 + b, 1, 6, CLUBD); p.px(21 + x, 25 + b, IRON); p.px(23 + x, 27 + b, IRON);
    }
    return p.frame();
  }
  function skeletonDead(k) {
    const p = new Painter(32, 32, SS);
    if (k === 0) {
      p.rect(10, 28, 12, 2, BONE); p.rect(12, 25, 8, 1, BONE); p.rect(12, 23, 8, 1, BONE); p.rect(15, 21, 2, 8, BSH);
      p.ellipse(17, 17, 4.3, 4, BONE); p.rect(15, 16, 2, 2, VOID); p.rect(19, 16, 2, 2, VOID); p.rect(21, 26, 4, 5, CLUB);
    } else {
      p.rect(6, 30, 20, 1, BSH); p.rect(8, 29, 7, 1, BONE); p.rect(17, 28, 8, 1, BONE);
      p.line(9, 30, 14, 27, BONE, 1); p.line(18, 30, 23, 28, BONE, 1); p.rect(11, 30, 6, 1, BONE);
      p.ellipse(20, 27, 4, 3.4, BONE); p.rect(18, 26, 2, 2, VOID); p.rect(21, 26, 2, 2, VOID); p.rect(3, 28, 6, 3, CLUB);
    }
    return p.frame();
  }

  const SL = '#5f9a40', SLD = '#2f5c26', SLL = '#88c45c', SLH = '#dcf8b4', SLM = '#1e0c0e', SLT = '#c24c66', SLW = '#f4f0dc';
  // a glossy green slime: a wobbling dome with bubbles inside, drips at the rim, two eyes on stalks
  function slug(o) {
    const p = new Painter(32, 32, SS), sq = o.sq || 0, rise = o.rise || 0, m = o.mouth || 0;
    const rx = 12.5 + sq * 1.5, ry = 7.5 - sq * 1.2 + rise, cy = 31 - ry;
    p.ellipse(16, cy, rx, ry, SLD);
    p.ellipse(16, cy - 0.45, rx - 0.7, ry - 0.7, SL);
    p.ellipse(14.2, cy - ry * 0.3, rx * 0.66, ry * 0.52, SLL);              // lit upper half
    for (const dx of [-7, 2.5, 8]) { p.ellipse(16 + dx, cy - ry * 0.15 + Math.abs(dx) * 0.2, 0.55, 1.1, SLL); p.dot(16 + dx - 0.2, cy - ry * 0.15 + Math.abs(dx) * 0.2 - 0.6, SLH); }   // slick runs down the sides
    [[20.5, cy + 2.4, 1.3], [9.5, cy + 1.6, 0.9], [22.6, cy - 1.4, 0.7], [12.4, cy + 3.8, 0.6], [18, cy - ry * 0.55, 0.55]].forEach(([x, y, r]) => {
      p.ellipse(x, y, r, r, SLL); p.dot(x - r * 0.45, y - r * 0.45, SLH);
    });
    p.ellipse(10.4, cy - ry * 0.5, 2.3, 1.05, SLH); p.dot(13.4, cy - ry * 0.74, SLH); p.dot(14, cy - ry * 0.78, SLH);   // gloss
    const top = cy - ry + 0.9;
    for (const [ex, lean] of [[12.5, -1.2], [19.5, 1.2]]) {
      p.line(ex, top + 1.2, ex + lean, top - 4.2, SLD, 1); p.line(ex - 0.2, top + 1, ex + lean - 0.2, top - 4, SL, 0.5);
      const x = ex + lean, y = top - 5.6;
      p.ellipse(x, y, 2.3, 2.4, SLD); p.ellipse(x, y, 1.85, 1.95, SLW);
      p.ellipse(x + lean * 0.25, y + 0.3, 1, 1.15, '#3a5a22'); p.ellipse(x + lean * 0.25, y + 0.35, 0.5, 0.6, '#0c100a'); p.dot(x - 0.7, y - 0.8, '#ffffff');
    }
    const my = cy + ry * 0.22;
    if (m > 0) {
      const mw = 3 + m * 1.6, mh = 0.9 + m * 1.05;
      p.ellipse(16, my, mw + 0.8, mh + 0.7, SLD);                          // lips
      p.ellipse(16, my, mw, mh, SLM);                                     // throat
      p.ellipse(16, my + mh * 0.5, mw * 0.62, mh * 0.42, SLT);              // tongue
      p.rect(15.8, my + mh * 0.25, 0.5, mh * 0.5, '#8a2c44');
      const nT = Math.max(3, Math.round(mw * 0.9));
      for (let i = 0; i < nT; i++) {                                       // a row of small fangs above and below
        const tx = 16 - mw * 0.72 + (i + 0.5) * (mw * 1.44 / nT);
        p.rect(tx - 0.5, my - mh + 0.1, 1, 0.5, SLW); p.rect(tx - 0.25, my - mh + 0.6, 0.5, 0.5, SLW);
        if (i % 2 && mh > 1.6) { p.rect(tx - 0.5, my + mh - 0.6, 1, 0.5, SLW); p.rect(tx - 0.25, my + mh - 1.1, 0.5, 0.5, SLW); }
      }
    } else {
      p.line(12.5, my - 0.3, 14.5, my + 0.4, SLD, 0.5); p.line(14.5, my + 0.4, 17.5, my + 0.4, SLD, 0.5); p.line(17.5, my + 0.4, 19.5, my - 0.3, SLD, 0.5);
    }
    return p.frame();
  }
  function slugDead(k) {
    const p = new Painter(32, 32, SS);
    if (k === 0) {
      p.ellipse(16, 28, 14, 4, SLD); p.ellipse(16, 27.5, 12.5, 3.1, SL); p.ellipse(13, 26.6, 6, 1.4, SLL);
      p.ellipse(11, 23.6, 1.7, 1.7, SLW); p.ellipse(21, 23.9, 1.7, 1.7, SLW); p.dot(11, 24, '#0c100a'); p.dot(21.5, 24, '#0c100a');
      [[19, 28, 0.8], [8, 28.3, 0.6]].forEach(([x, y, r]) => p.ellipse(x, y, r, r, SLL));
    } else {
      p.ellipse(16, 30, 15, 2, SLD); p.ellipse(15, 29.6, 12, 1.3, SL); p.ellipse(12, 29.3, 5, 0.6, SLL); p.ellipse(22, 29.2, 1.2, 0.8, SLW);
    }
    return p.frame();
  }


  // ---------- More monsters (biomes past the crypt) ----------
  const RAT = '#6b5a4c', RATD = '#4a3d33', RATL = '#8f7c6a', PINK = '#d89a9a';
  function rat(o) {
    const p = new Painter(32, 32, SS), b = o.bob || 0, rise = o.rise || 0, sq = o.sq || 0, hy = 21 - rise + b;
    p.line(22, 28, 29, 25 - b, PINK, 1); p.line(29, 25 - b, 30, 20, PINK, 1);
    p.ellipse(16, 26 - rise * 0.4, 10 + sq, 5 - sq * 0.5, RATD); p.ellipse(16, 25.5 - rise * 0.4, 9 + sq, 4 - sq * 0.5, RAT); p.ellipse(12.5, 23.5 - rise * 0.4, 4, 1.5, RATL);
    p.rect(8 + (o.legL || 0), 30, 3, 2, PINK); p.rect(21 - (o.legR || 0), 30, 3, 2, PINK);
    p.ellipse(11.5, hy - 3.5, 2.3, 2.5, RATD); p.ellipse(20.5, hy - 3.5, 2.3, 2.5, RATD); p.px(11, hy - 3, PINK); p.px(20, hy - 3, PINK);
    p.ellipse(16, hy, 5, 4, RAT); p.ellipse(16, hy + 2.5, 2.6, 2, RATL); p.px(15, hy + 3, '#2a1a1a'); p.px(16, hy + 3, '#2a1a1a');
    p.px(14, hy - 1, '#ff3a2a'); p.px(18, hy - 1, '#ff3a2a');
    if (o.mouth) { p.rect(14, hy + 4, 4, 1 + o.mouth, '#2a1010'); p.px(14, hy + 4, '#f4f0d8'); p.px(17, hy + 4, '#f4f0d8'); }
    for (let i = 0; i < 10; i++) { const fx = 8.5 + i * 1.5, fy = 22.4 - rise * 0.4 - Math.sin(i / 9 * Math.PI) * 2.2; p.line(fx, fy, fx + 0.9, fy + 1.4, RATD, 0.5); }   // fur
    for (let i = 1; i < 5; i++) p.dot(lerp(22, 29, i / 5), lerp(28, 25 - b, i / 5), '#b07070');   // tail rings
    p.line(12, hy + 2, 7, hy + 1, '#cfc2b0', 0.5); p.line(12, hy + 2.5, 7.5, hy + 3.2, '#cfc2b0', 0.5); p.line(20, hy + 2, 25, hy + 1, '#cfc2b0', 0.5); p.line(20, hy + 2.5, 24.5, hy + 3.2, '#cfc2b0', 0.5);
    p.dot(14.4, hy - 1.4, '#ffd0c0'); p.dot(18.4, hy - 1.4, '#ffd0c0');
    for (const cx of [8.5 + (o.legL || 0), 21.5 - (o.legR || 0)]) { p.dot(cx, 31.5, '#e8e0d0'); p.dot(cx + 1, 31.5, '#e8e0d0'); }
    return p.frame();
  }
  function ratDead(k) {
    const p = new Painter(32, 32, SS);
    p.ellipse(16, 29, 10, 2.8 - k, RATD); p.ellipse(15, 28.6, 8, 1.9 - k * 0.6, RAT); p.line(25, 30, 30, 29, PINK, 1);
    if (!k) { p.rect(9, 26, 2, 2, PINK); p.rect(21, 26, 2, 2, PINK); }
    return p.frame();
  }

  const BATB = '#3a2c38', BATW = '#55404f', BATD = '#241a22';
  function bat(o) {
    const p = new Painter(32, 32, SS), w = o.wing || 0, cy = 16 + (o.bob || 0);
    const midY = [9, 14, 20][w], tipY = [4, 12, 24][w];
    for (const sd of [-1, 1]) {
      const bone = k => k < 6 ? lerp(cy - 1, midY, k / 6) : lerp(midY, tipY, (k - 6) / 9);
      const low = k => cy + 4 - Math.max(0, k - 9) * 0.5 + (k % 5 < 2 ? 0 : 1.5);
      for (let k = 0; k <= 15; k++) {   // the membrane, one column at a time, scalloped along the bottom
        const y0 = Math.min(bone(k), low(k)), y1 = Math.max(bone(k), low(k));
        p.rect(16 + sd * (3 + k), y0, 1, y1 - y0 + 1, k > 12 ? BATB : BATW);
      }
      for (let k = 0; k < 15; k++) p.line(16 + sd * (3 + k), bone(k), 16 + sd * (4 + k), bone(k + 1), BATD, 0.5);   // leading-edge bone
      for (const f of [5, 10, 15]) p.line(16 + sd * 3, cy - 1, 16 + sd * (3 + f), low(f) - 0.5, BATD, 0.5);           // finger bones
    }
    p.ellipse(16, cy + 1, 3.6, 5, BATB);
    p.rect(13, cy - 7, 2, 4, BATB); p.rect(17, cy - 7, 2, 4, BATB);
    p.ellipse(16, cy - 3, 3.2, 2.8, BATB);
    p.px(15, cy - 3, '#ff4030'); p.px(17, cy - 3, '#ff4030');
    p.rect(13.5, cy - 6.5, 1, 2, '#6a3a4a'); p.rect(17.5, cy - 6.5, 1, 2, '#6a3a4a');                    // inner ears
    for (let i = 0; i < 6; i++) p.dot(14.5 + hash2(i, 3, 9) * 3, cy - 1 + hash2(i, 4, 9) * 5, '#4c3a48');   // fur
    if (!o.mouth) { p.dot(15.5, cy - 1.2, '#f4f0d8'); p.dot(16.5, cy - 1.2, '#f4f0d8'); }
    if (o.mouth) { p.rect(15, cy - 1, 3, 1 + o.mouth, '#1a0808'); p.px(15, cy - 1, '#f4f0d8'); p.px(17, cy - 1, '#f4f0d8'); }
    return p.frame();
  }
  function batDead(k) {
    const p = new Painter(32, 32, SS);
    p.ellipse(16, 30 - k, 9, 1.6, BATW); p.ellipse(16, 29.5 - k, 3, 2, BATB); p.px(15, 29 - k, '#5a1a1a');
    return p.frame();
  }

  const HUSK = '#7d8a6c', HUSKD = '#5a664e', HUSKL = '#9aa884', RAG = '#4a4438', RAGD = '#2f2b24';
  function husk(o) {
    const p = new Painter(32, 32, SS), b = o.bob || 0, x = o.lean || 0, hip = 21 + b;
    p.rect(12 + x, hip, 3, 10 - (o.legL || 0), HUSKD); p.rect(17 + x, hip, 3, 10 - (o.legR || 0), HUSKD);
    p.rect(11 + x, 31 - (o.legL || 0), 4, 1, RAGD); p.rect(17 + x, 31 - (o.legR || 0), 4, 1, RAGD);
    const arm = (sx, ex, ey) => { p.line(sx, 11 + b, ex, ey, HUSKD, 3); p.rect(ex - 1, ey - 1, 3, 3, HUSKL); };
    if (o.arm === 'up') { arm(10 + x, 6 + x, 1 + b); arm(22 + x, 26 + x, 1 + b); }
    else if (o.arm === 'mid') { arm(10 + x, 5 + x, 8 + b); arm(22 + x, 27 + x, 8 + b); }
    else if (o.arm === 'follow') { arm(10 + x, 19 + x, 26 + b); arm(22 + x, 13 + x, 26 + b); }
    else if (o.arm === 'swing') { arm(10 + x, 13 + x, 22 + b); arm(22 + x, 19 + x, 22 + b); }
    else { arm(10 + x, 6 + x, 16 + b); arm(22 + x, 26 + x, 16 + b); }
    p.ellipse(16 + x, 15 + b, 6.5, 7, HUSKD); p.ellipse(15.3 + x, 14.6 + b, 5.6, 6.4, HUSK);
    p.px(14 + x, 13 + b, HUSKL); p.px(13 + x, 15 + b, HUSKL); p.rect(17 + x, 17 + b, 2, 3, '#4a3a30');
    p.rect(10 + x, hip - 1, 12, 4, RAG); for (let i = 0; i < 12; i += 2) p.px(10 + x + i, hip + 3, RAG); p.rect(10 + x, hip - 1, 12, 1, RAGD);
    p.ellipse(16 + x, 6 + b, 4.2, 4.5, HUSK); p.rect(18 + x, 4 + b, 2, 6, HUSKD);
    p.rect(13 + x, 5 + b, 2, 2, '#1a1c14'); p.rect(17 + x, 5 + b, 2, 2, '#1a1c14'); p.px(13 + x, 5 + b, '#d8e8a0'); p.px(18 + x, 5 + b, '#d8e8a0');
    p.rect(14 + x, 9 + b, 4, o.arm === 'up' ? 2 : 1, '#2a1c18');
    for (let i = 0; i < 3; i++) p.line(12.6 + x, 12.6 + b + i * 1.8, 18 + x, 12.6 + b + i * 1.8, HUSKD, 0.5);   // ribs under the skin
    for (let i = 0; i < 5; i++) p.dot(13.2 + x + i * 1.2, 18.2 + b + (i & 1) * 0.5, '#2a2a20');                // stitched seam
    p.ellipse(19 + x, 15 + b, 1, 0.8, '#a8b08a'); p.dot(18.7 + x, 14.7 + b, '#d0d8b0');                         // a bloated blister
    for (let i = 0; i < 6; i++) p.line(10.5 + x + i * 2, hip + 3, 10.2 + x + i * 2, hip + 4.5 + hash2(i, 1, 4) * 1.5, RAGD, 0.5);   // frayed hem
    p.line(12 + x, 2 + b, 11 + x, 8 + b, '#2a2a20', 1); p.line(14 + x, 1 + b, 14 + x, 3 + b, '#2a2a20', 1); p.line(19 + x, 2 + b, 21 + x, 7 + b, '#2a2a20', 1);
    return p.frame();
  }
  function huskDead(k) {
    const p = new Painter(32, 32, SS);
    if (!k) { p.ellipse(16, 26, 7, 4, HUSKD); p.ellipse(15, 25.5, 6, 3.4, HUSK); p.ellipse(16, 20, 4, 3.5, HUSK); p.rect(10, 28, 12, 3, RAG); }
    else { p.ellipse(16, 29.5, 11, 2.4, HUSKD); p.ellipse(15, 29, 9, 1.8, HUSK); p.ellipse(25, 29, 3.4, 2.4, HUSK); p.rect(8, 30, 10, 1, RAG); }
    return p.frame();
  }

  const CAP = '#8a3a5a', CAPD = '#5e2440', CAPS = '#ecdcc4', STALK = '#d8ccb0', STALKD = '#a89c80', GLOW = '#9cf0d0';
  function shambler(o) {
    const p = new Painter(32, 32, SS), b = o.bob || 0, puff = o.puff || 0;
    p.line(14, 25 + b, 11 + (o.legL || 0), 31, STALKD, 2); p.line(18, 25 + b, 21 - (o.legR || 0), 31, STALKD, 2);
    p.ellipse(16, 20 + b, 6, 7, STALKD); p.ellipse(15.4, 19.6 + b, 5, 6.4, STALK);
    const ay = o.arm === 'up' ? 9 : o.arm === 'mid' ? 13 : o.arm === 'swing' ? 22 : o.arm === 'follow' ? 27 : 18;
    p.line(10, 17 + b, 6, ay + b, STALKD, 2); p.line(22, 17 + b, 26, ay + b, STALKD, 2);
    p.px(14, 18 + b, GLOW); p.px(17, 18 + b, GLOW); p.rect(15, 21 + b, 2, 1, '#5a4a3a');
    const rx = 12 + puff, cy = 10 + b - puff * 0.5;
    p.ellipse(16, cy, rx, 7 + puff * 0.5, CAPD); p.ellipse(15.5, cy - 0.6, rx - 1, 6.4 + puff * 0.5, CAP);
    p.rect(17 - rx, cy + 1, rx * 2 - 2, 2, CAPD);
    for (let x = 18 - rx; x < 14 + rx; x += 3) p.px(x, cy + 2, GLOW);
    p.ellipse(11, cy - 3, 2, 1.4, CAPS); p.ellipse(18, cy - 4.5, 1.6, 1.2, CAPS); p.ellipse(22, cy - 1, 1.4, 1, CAPS); p.ellipse(8, cy, 1, 1, CAPS);
    p.dot(10.4, cy - 3.6, '#ffffff'); p.dot(17.6, cy - 5, '#ffffff'); p.dot(21.6, cy - 1.4, '#ffffff');
    for (let gx = 19 - rx; gx < 13 + rx; gx += 1.5) p.line(gx, cy + 2.6, gx + (gx < 16 ? 0.6 : -0.6), cy + 4, CAPD, 0.5);   // gills under the cap
    p.line(14, 20 + b, 14.4, 25 + b, STALKD, 0.5); p.line(17.4, 19 + b, 17, 24.5 + b, STALKD, 0.5);                       // stalk fibres
    if (o.spores) for (let i = 0; i < 14; i++) p.px(4 + hash2(i, 1, 7) * 24, 2 + hash2(i, 2, 7) * 26, i & 1 ? GLOW : '#c8f0a0');
    return p.frame();
  }
  function shamblerDead(k) {
    const p = new Painter(32, 32, SS);
    if (!k) { p.ellipse(16, 27, 6, 4, STALKD); p.ellipse(19, 22, 11, 5, CAPD); p.ellipse(18.5, 21.5, 10, 4.4, CAP); p.ellipse(14, 20, 1.6, 1, CAPS); }
    else { p.ellipse(16, 30, 13, 2, CAPD); p.ellipse(16, 29.6, 11, 1.4, CAP); p.ellipse(10, 30, 4, 1.2, STALK); }
    return p.frame();
  }

  const IMP = '#c0402a', IMPD = '#842818', IMPL = '#e86a40', HORN = '#2a1a14', F1 = '#ffb030', F2 = '#ff6a18', F3 = '#fff0a0';
  const flame = (p, x, y, r) => { p.ellipse(x, y, r, r * 1.15, F2); p.ellipse(x, y + r * 0.2, r * 0.65, r * 0.7, F1); p.ellipse(x, y + r * 0.3, r * 0.3, r * 0.35, F3); };
  function imp(o) {
    const p = new Painter(32, 32, SS), b = o.bob || 0;
    p.ellipse(9, 15 + b, 5, 6, '#3a1a14'); p.ellipse(23, 15 + b, 5, 6, '#3a1a14');
    p.line(19, 24 + b, 26, 27, IMPD, 1); p.px(27, 26, IMPD); p.px(27, 28, IMPD);
    p.line(14, 23 + b, 12 + (o.legL || 0), 30, IMPD, 2); p.line(18, 23 + b, 20 - (o.legR || 0), 30, IMPD, 2);
    p.rect(10 + (o.legL || 0), 30, 3, 2, HORN); p.rect(19 - (o.legR || 0), 30, 3, 2, HORN);
    p.ellipse(16, 19 + b, 5, 6, IMPD); p.ellipse(15.5, 18.6 + b, 4.2, 5.4, IMP); p.px(14, 17 + b, IMPL);
    p.line(11, 16 + b, 8, 21 + b, IMPD, 2);
    p.ellipse(16, 10 + b, 5, 4.5, IMP); p.rect(18, 8 + b, 2, 5, IMPD);
    p.line(12, 7 + b, 9, 2 + b, HORN, 2); p.line(20, 7 + b, 23, 2 + b, HORN, 2);
    p.rect(13, 9 + b, 2, 2, '#ffe040'); p.rect(17, 9 + b, 2, 2, '#ffe040'); p.px(14, 10 + b, '#3a1a00'); p.px(17, 10 + b, '#3a1a00');
    p.rect(13, 13 + b, 6, 1, '#3a0a08'); p.px(14, 12 + b, '#f4f0d8'); p.px(17, 12 + b, '#f4f0d8');
    p.ellipse(16, 20.4 + b, 2.2, 2.8, IMPL); p.line(14.8, 19 + b, 17.2, 19 + b, IMPD, 0.5); p.line(15, 21 + b, 17, 21 + b, IMPD, 0.5);   // belly
    for (const sd of [-1, 1]) { p.line(16 + sd * 7, 11 + b, 16 + sd * 11, 18 + b, '#5a2a20', 0.5); p.line(16 + sd * 7, 11 + b, 16 + sd * 9, 20 + b, '#5a2a20', 0.5); }   // wing bones
    p.dot(10.6, 4 + b, '#5a3a2a'); p.dot(21.4, 4 + b, '#5a3a2a'); p.dot(11.4, 5.6 + b, '#5a3a2a'); p.dot(20.6, 5.6 + b, '#5a3a2a');      // horn ridges
    if (o.arm === 'up') { p.line(21, 16 + b, 24, 8 + b, IMPD, 2); flame(p, 24.5, 4.5 + b, 3.6); }
    else if (o.arm === 'mid') { p.line(21, 16 + b, 25, 12 + b, IMPD, 2); flame(p, 25.5, 9.5 + b, 2.6); }
    else if (o.arm === 'swing') { p.line(21, 16 + b, 18, 23 + b, IMPD, 2); }
    else if (o.arm === 'follow') { p.line(21, 16 + b, 13, 25 + b, IMPD, 2); p.px(8, 22 + b, F1); p.px(10, 27 + b, F2); p.px(6, 26 + b, F3); }
    else { p.line(21, 16 + b, 24, 20 + b, IMPD, 2); flame(p, 24.5, 21 + b, 1.8); }
    return p.frame();
  }
  function impDead(k) {
    const p = new Painter(32, 32, SS);
    if (!k) { p.ellipse(16, 26, 5, 4, IMPD); p.ellipse(16, 21, 4.4, 3.6, IMP); p.line(13, 19, 11, 16, HORN, 2); p.line(19, 19, 21, 16, HORN, 2); }
    else { p.ellipse(16, 30, 11, 1.8, '#2a1410'); p.ellipse(14, 29.5, 6, 1.4, IMPD); p.px(20, 29, F1); p.px(8, 30, F2); }
    return p.frame();
  }

  const WR = '#a8c0d8', WRD = '#6e88a8', WRL = '#dcecf8', WRV = '#0c121a', WEYE = '#7af0ff';
  function wraith(o) {
    const p = new Painter(32, 32, SS), b = o.bob || 0;
    for (let y = 11; y < 32; y++) {
      const w = 7 + (y - 11) * 0.45, x0 = Math.round(16 - w), x1 = Math.round(16 + w);
      for (let x = x0; x <= x1; x++) {
        const len = 26 + hash2(x >> 1, 4, 13) * 6 + (o.sway ? Math.sin(x * 0.7 + o.sway) * 1.5 : 0);
        if (y + b > len) continue;
        p.px(x, y + b, x > 16 + w * 0.55 ? WRD : (x + y) % 7 === 0 ? WRL : WR);
      }
    }
    const ay = o.arm === 'up' ? 3 : o.arm === 'mid' ? 9 : o.arm === 'swing' ? 20 : o.arm === 'follow' ? 25 : 15;
    for (const sd of [-1, 1]) {
      p.line(16 + sd * 7, 13 + b, 16 + sd * 12, ay + b, WRD, 3);
      p.line(16 + sd * 12, ay + b, 16 + sd * 14, ay + 3 + b, WRL, 1); p.line(16 + sd * 12, ay + b, 16 + sd * 12, ay + 4 + b, WRL, 1);
    }
    p.ellipse(16, 8 + b, 6, 6.5, WRD); p.ellipse(15.6, 7.6 + b, 5.2, 5.8, WR);
    p.ellipse(16, 9.5 + b, 3.4, 4, WRV);
    p.px(14, 8 + b, WEYE); p.px(17, 8 + b, WEYE); p.px(14, 9 + b, '#3ab0c8'); p.px(17, 9 + b, '#3ab0c8');
    for (const fx of [11.5, 14.5, 17.5, 20.5]) p.line(fx, 15 + b, fx + (fx - 16) * 0.25, 27 + b, WRD, 0.5);   // folds in the shroud
    p.line(10.6, 6 + b, 12, 2.6 + b, WRL, 0.5); p.line(12, 2.6 + b, 15, 1.6 + b, WRL, 0.5);                // hood rim catching light
    for (let i = 0; i < 4; i++) p.dot(12 + i * 2.6, 13.5 + b + (i & 1), '#8aa4c0');
    return p.frame();
  }
  function wraithDead(k) {
    const p = new Painter(32, 32, SS);
    if (!k) { p.ellipse(16, 27, 10, 4, WR); p.ellipse(18, 26, 6, 2.6, WRD); p.ellipse(13, 24, 3, 2.6, WRD); }
    else { p.ellipse(16, 30, 12, 1.6, WRD); p.ellipse(14, 29.6, 6, 1, WRL); }
    return p.frame();
  }

  function bolt(kind, k) {
    const p = new Painter(16, 16);
    if (kind === 'ice') {
      p.ellipse(8, 8, 5 + k, 5 + k, '#3ab0e0'); p.ellipse(8, 8, 3.4, 3.4, '#a8ecff'); p.rect(7, 2 - k, 2, 12 + k * 2, '#e8fcff'); p.rect(2 - k, 7, 12 + k * 2, 2, '#e8fcff');
    } else { flame(p, 8, 8, 4.4 + k * 0.8); p.px(3, 3 + k, F1); p.px(12, 12 - k, F2); }
    return p.frame();
  }

  function arrowTail(k) {   // an arrow seen from behind: fletching cross round the nock
    const p = new Painter(16, 16);
    p.rect(7, 3 + k, 2, 10 - k * 2, '#e8e0c8'); p.rect(3 + k, 7, 10 - k * 2, 2, '#c03a2a'); p.rect(7, 7, 2, 2, '#5a3e24');
    return p.frame();
  }
  function brazier(k) {
    const p = new Painter(24, 32), IR = '#3a3632', IRL = '#5d5852';
    p.line(8, 31, 11, 20, IR, 2); p.line(16, 31, 13, 20, IR, 2); p.rect(11, 18, 2, 6, IR);
    p.rect(5, 15, 14, 4, IRL); p.rect(6, 19, 12, 1, IR); p.rect(5, 15, 14, 1, '#7a746c');
    p.rect(7, 14, 10, 2, '#8a2a10');
    const hs = [[6, 10, 7], [9, 7, 10], [7, 11, 6]][k];
    hs.forEach((h, j) => {
      const fx = 8.5 + j * 3.5;
      p.ellipse(fx, 14 - h / 2, 2.4, h / 2, '#e05a18');
      p.ellipse(fx, 14 - h / 2 + 1, 1.3, Math.max(1, h / 2 - 1.5), '#ffb030');
    });
    p.rect(10, 12, 4, 2, '#fff0a0');
    return p.frame();
  }
  // Waystone textures for the 3D stone (drawn as solid boxes by the dungeon renderer): plain dressed stone in the
  // biome's own rock colour, and the shaft's face with four carved glyphs whose glow climbs upward (4 frames).
  // Texel density matches the walls: about 64 texels per unit.
  const wayCache = {};
  function wayTex(key) {
    if (wayCache[key]) return wayCache[key];
    const wt = biomes[key].wall;
    let ar = 0, ag = 0, ab = 0, n = 0;
    for (let i = 0; i < wt.length; i++) { const c = wt[i], r = c & 255, g = (c >> 8) & 255, bb = (c >> 16) & 255; if (r + g + bb < 150) continue; ar += r; ag += g; ab += bb; n++; }
    ar /= n; ag /= n; ab /= n;
    const tex = (w, h, seed, fn) => {
      const data = new Uint32Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let k = 0.86 + vnoise(x, y, 8, seed) * 0.2 + vnoise(x, y, 4, seed + 1) * 0.1 + hash2(x, y, seed + 2) * 0.07;
        if (x === 0 || y === 0) k *= 1.15; if (x === w - 1 || y === h - 1) k *= 0.7;      // dressed, bevelled edges
        if (hash2(x >> 2, y >> 1, seed + 3) > 0.94) k *= 0.8;                           // chisel marks
        k *= fn ? fn(x, y) : 1;
        data[y * w + x] = rgb(ar * k, ag * k, ab * k);
      }
      return { w, h, data };
    };
    const stone = tex(24, 24, 61), plinth = tex(44, 8, 71, (x, y) => 0.78);
    const GLY = [['01110', '10001', '10101', '00100', '00100', '01010', '10001'], ['10001', '01010', '00100', '11111', '00100', '01010', '10001'],
      ['00100', '01110', '10101', '00100', '10101', '01110', '00100'], ['11100', '10010', '11100', '10010', '10001', '00010', '00111']];
    const shaft = [];
    for (let k = 0; k < 4; k++) {
      const t = tex(22, 52, 81, (x, y) => 1.04 - y / 52 * 0.12), d = t.data, glowRow = 44 - k * 11;
      GLY.forEach((rows, gi) => rows.forEach((row, ry) => [...row].forEach((ch, rx) => {
        if (ch !== '1') return;
        const x = 8 + rx, y = 6 + gi * 10 + ry;
        const near = Math.abs(y - glowRow) < 6, c = near ? [200, 248, 255] : [80, 190, 225];
        d[y * 22 + x] = (rgb(c[0], c[1], c[2]) & 0x00ffffff | (250 << 24)) >>> 0;
        for (const [ox, oy] of [[1, 0], [0, 1], [1, 1]]) { const j = (y + oy) * 22 + x + ox; if ((d[j] >>> 24) !== 250) d[j] = rgb(ar * 0.3, ag * 0.3, ab * 0.3); }
      })));
      shaft.push(t);
    }
    return (wayCache[key] = { stone, plinth, shaft });
  }
  function gold() {
    const p = new Painter(16, 16), G = '#e8b830', GD = '#a87818', GL = '#fff0a0';
    [[5, 13], [10, 13], [7.5, 11], [12, 11.5], [4, 10.5]].forEach(([x, y]) => { p.ellipse(x, y, 3, 1.6, GD); p.ellipse(x, y - 0.6, 2.6, 1.2, G); p.px(Math.round(x) - 1, Math.round(y) - 1, GL); });
    return p.frame();
  }
  function potion() {
    const p = new Painter(16, 16);
    p.rect(7, 2, 2, 3, '#c9b48a'); p.rect(6, 1, 4, 1, '#7a5a3a');
    p.ellipse(8, 10.5, 4.5, 4.5, '#5a1a1a'); p.ellipse(8, 10.5, 3.6, 3.6, '#d0302a'); p.rect(6, 8, 1, 2, '#ff9a8a');
    return p.frame();
  }

  // ---------- First-person sword (pivot at the grip, ~ (8,45)) ----------
  function sword() {
    const p = new Painter(16, 58);
    p.rect(6, 4, 4, 34, '#b9c2cc'); p.rect(6, 4, 1, 34, '#eef3fa'); p.rect(9, 4, 1, 34, '#7d8692'); p.rect(7, 7, 1, 29, '#d6dde6');
    p.rect(7, 1, 2, 3, '#b9c2cc'); p.px(7, 0, '#eef3fa'); p.rect(6, 3, 4, 1, '#b9c2cc');
    p.rect(1, 38, 14, 3, '#b08a3c'); p.rect(1, 38, 14, 1, '#e0be6a'); p.rect(1, 40, 14, 1, '#6e5220'); p.px(0, 39, '#b08a3c'); p.px(15, 39, '#b08a3c');
    p.rect(6, 41, 4, 9, '#5a3a22'); for (let y = 42; y < 50; y += 2) p.rect(6, y, 4, 1, '#3e2716');
    p.rect(3, 42, 10, 7, '#5b4433'); p.rect(3, 42, 10, 1, '#7a5e46'); p.rect(4, 44, 8, 1, '#3d2c20'); p.rect(4, 46, 8, 1, '#3d2c20'); p.rect(12, 43, 2, 5, '#4a3628');
    p.rect(5, 49, 6, 2, '#b08a3c'); p.rect(5, 49, 6, 1, '#e0be6a');
    p.rect(4, 51, 9, 7, '#6b5038'); p.rect(4, 51, 9, 1, '#8a6a4a'); p.rect(11, 52, 2, 6, '#4e3a28');
    return p.c;
  }

  // ---------- Overworld hero (16x24) ----------
  function hero(f) {
    const p = new Painter(16, 24);
    const SK = '#e3b48a', TUN = '#3e66a8', TUND = '#2c4a80', BELT = '#5a3a20', LEG = '#4b3a2c', BOOT = '#2a1e16', HELM = '#a9b2bc', HELMD = '#6d7680', CAPE = '#9c2f2f';
    const la = f === 1 ? 1 : 0, ra = f === 2 ? 1 : 0;
    p.rect(4, 9, 8, 11, CAPE);
    p.rect(5, 17, 2, 5 - la, LEG); p.rect(9, 17, 2, 5 - ra, LEG);
    p.rect(4, 22 - la, 3, 2, BOOT); p.rect(9, 22 - ra, 3, 2, BOOT);
    p.rect(4, 9, 8, 8, TUN); p.rect(10, 9, 2, 8, TUND); p.rect(4, 15, 8, 1, BELT); p.px(8, 15, '#d8b040');
    p.rect(2, 10 + ra, 2, 6, TUN); p.rect(12, 10 + la, 2, 6, TUND); p.rect(2, 16 + ra, 2, 1, SK); p.rect(12, 16 + la, 2, 1, SK);
    p.rect(5, 3, 6, 6, SK); p.rect(9, 3, 2, 6, '#c9966e'); p.px(6, 5, '#222'); p.px(9, 5, '#222');
    p.rect(4, 1, 8, 3, HELM); p.rect(4, 3, 1, 3, HELMD); p.rect(11, 3, 1, 3, HELMD); p.rect(10, 1, 2, 2, HELMD); p.rect(7, 0, 2, 1, HELM);
    p.rect(13, 3, 1, 7, '#b08a3c'); p.rect(12, 5, 3, 1, '#b08a3c');
    return p.c;
  }

  const enemies = {
    skeleton: {
      walk: [skeleton({ legR: 2 }), skeleton({ bob: 1 }), skeleton({ legL: 2 }), skeleton({ bob: 1, lean: 0 })],
      idle: skeleton({}),
      windup: [skeleton({ arm: 'mid' }), skeleton({ arm: 'up', lean: 1 })],
      strike: [skeleton({ arm: 'swing', lean: -1, bob: 1 }), skeleton({ arm: 'follow', lean: -2, bob: 1 })],
      dead: [skeletonDead(0), skeletonDead(1)],
    },
    slug: {
      walk: [slug({ sq: 0 }), slug({ sq: 0.6 }), slug({ sq: 1.2 }), slug({ sq: 0.6 })],
      idle: slug({ sq: 0.5 }),
      windup: [slug({ rise: 2.5, sq: -0.5, mouth: 0.5 }), slug({ rise: 5, sq: -1, mouth: 1 })],
      strike: [slug({ sq: 2, mouth: 2.5 }), slug({ sq: 1.2, mouth: 1.2 })],
      dead: [slugDead(0), slugDead(1)],
    },
    rat: {
      walk: [rat({ legL: 2, bob: 1 }), rat({}), rat({ legR: 2 }), rat({ bob: 1 })], idle: rat({}),
      windup: [rat({ rise: 2 }), rat({ rise: 4, mouth: 1 })], strike: [rat({ sq: 2, mouth: 2 }), rat({ sq: 1, mouth: 1 })], dead: [ratDead(0), ratDead(1)],
    },
    bat: {
      walk: [bat({ wing: 0 }), bat({ wing: 1 }), bat({ wing: 2, bob: 1 }), bat({ wing: 1, bob: 1 })], idle: bat({ wing: 1 }),
      windup: [bat({ wing: 1, bob: -1 }), bat({ wing: 0, bob: -2, mouth: 1 })], strike: [bat({ wing: 2, bob: 2, mouth: 2 }), bat({ wing: 1, bob: 1, mouth: 1 })], dead: [batDead(0), batDead(1)],
    },
    husk: {
      walk: [husk({ legR: 2 }), husk({ bob: 1 }), husk({ legL: 2, lean: 1 }), husk({ bob: 1, lean: 1 })], idle: husk({}),
      windup: [husk({ arm: 'mid' }), husk({ arm: 'up', lean: 1 })], strike: [husk({ arm: 'swing', lean: -1, bob: 1 }), husk({ arm: 'follow', lean: -1, bob: 1 })], dead: [huskDead(0), huskDead(1)],
    },
    shambler: {
      walk: [shambler({ legR: 2 }), shambler({ bob: 1 }), shambler({ legL: 2 }), shambler({ bob: 1 })], idle: shambler({}),
      windup: [shambler({ arm: 'mid', puff: 1 }), shambler({ arm: 'up', puff: 2 })], strike: [shambler({ arm: 'swing', spores: 1, bob: 1 }), shambler({ arm: 'follow', spores: 1, bob: 1, puff: -1 })], dead: [shamblerDead(0), shamblerDead(1)],
    },
    imp: {
      walk: [imp({ legR: 2 }), imp({ bob: 1 }), imp({ legL: 2 }), imp({ bob: 1 })], idle: imp({}),
      windup: [imp({ arm: 'mid' }), imp({ arm: 'up' })], strike: [imp({ arm: 'swing', bob: 1 }), imp({ arm: 'follow', bob: 1 })], dead: [impDead(0), impDead(1)],
    },
    wraith: {
      walk: [wraith({ sway: 0 }), wraith({ sway: 1 }), wraith({ sway: 2, bob: 1 }), wraith({ sway: 3, bob: 1 })], idle: wraith({ sway: 1 }),
      windup: [wraith({ arm: 'mid' }), wraith({ arm: 'up', bob: -1 })], strike: [wraith({ arm: 'swing', bob: 1 }), wraith({ arm: 'follow', bob: 1 })], dead: [wraithDead(0), wraithDead(1)],
    },
  };
  for (const k in enemies) finSet(enemies[k], GLOWS);
  // Bosses: a tinted copy of a monster, with a crown for the true bosses (the crown needs 6 more rows on top).
  function variant(set, tint, crown) {
    const one = f => {
      const S = f.w / 32, pad = crown ? 6 : 0, p = new Painter(32, f.h / S + pad, S);
      p.g.drawImage(f.canvas, 0, pad * S);
      const im = p.g.getImageData(0, 0, p.w, p.h), d = im.data;
      for (let i = 0; i < d.length; i += 4) { d[i] *= tint[0]; d[i + 1] *= tint[1]; d[i + 2] *= tint[2]; }
      p.g.putImageData(im, 0, 0);
      if (crown && f !== set.dead[1]) {
        let top = -1, sx = 0, n = 0;
        for (let y = pad * S; y < p.h && top < 0; y++) for (let x = 12 * S; x <= 20 * S; x++) if (d[(y * p.w + x) * 4 + 3] > 128) { top = y; }
        for (let x = 12 * S; x <= 20 * S; x++) if (d[(top * p.w + x) * 4 + 3] > 128) { sx += x; n++; }
        const cx = Math.round(sx / Math.max(1, n) / S), y0 = Math.floor(top / S) - 4;
        p.rect(cx - 4.5, y0 + 1.5, 10, 4.5, '#3a2808');
        p.rect(cx - 4, y0 + 2, 9, 3, '#e8b830'); p.rect(cx - 4, y0 + 4, 9, 1, '#a87818'); p.rect(cx - 4, y0 + 2, 9, 0.5, '#fff0a0');
        p.px(cx - 4, y0, '#e8b830'); p.px(cx - 4, y0 + 1, '#e8b830'); p.px(cx, y0 - 1, '#fff0a0'); p.rect(cx, y0, 1, 2, '#e8b830'); p.px(cx + 4, y0, '#e8b830'); p.px(cx + 4, y0 + 1, '#e8b830');
        p.px(cx, y0 + 3, '#d0302a'); p.px(cx - 2, y0 + 3, '#3ab0e0'); p.px(cx + 2, y0 + 3, '#3ab0e0'); p.dot(cx + 0.1, y0 + 3.1, '#ffb0a0');
      }
      return p.frame();
    };
    const m = v => Array.isArray(v) ? v.map(one) : one(v);
    return { walk: m(set.walk), idle: m(set.idle), windup: m(set.windup), strike: m(set.strike), dead: m(set.dead) };
  }
  const E = enemies;
  Object.assign(E, {
    slug_m: variant(E.slug, [1.15, 0.7, 1.1]), skeleton_b: variant(E.skeleton, [1, 0.95, 0.85], true),
    rat_m: variant(E.rat, [0.8, 0.75, 0.75]), husk_b: variant(E.husk, [0.8, 0.95, 1.1], true),
    shambler_m: variant(E.shambler, [0.9, 1.1, 0.8]), shambler_b: variant(E.shambler, [1.1, 0.9, 1.15], true),
    skeleton_m: variant(E.skeleton, [0.6, 0.5, 0.45]), imp_b: variant(E.imp, [1.1, 0.85, 0.7], true),
    wraith_m: variant(E.wraith, [0.9, 0.85, 1]), wraith_b: variant(E.wraith, [1.05, 1.05, 1.1], true),
  });

  // ---------- Town (daylight) textures ----------
  // Town walls are two storeys: each wall tile has an upper and a lower 64x64 texture.
  function paint(base, draw) {
    const p = new Painter(T, T);
    p.g.putImageData(new ImageData(new Uint8ClampedArray(base.buffer.slice(0)), T, T), 0, 0);
    draw(p);
    return p.frame().data;
  }
  const plasterBase = gen((x, y) => {
    const k = 0.9 + vnoise(x, y, 16, 41) * 0.12 + vnoise(x, y, 4, 42) * 0.06 + hash2(x, y, 43) * 0.05;
    return [214 * k, 198 * k, 166 * k];
  });
  const WOOD = '#4a3020', WOODL = '#6a4630', WOODD = '#2e1d13';
  function beamsUpper(p, brace) {
    // roof eave on top, then the floor beam at the bottom, posts at the tile seams
    for (let y = 0; y < 9; y++) for (let x = 0; x < T; x++) {
      const row = (y / 3) | 0, off = (row & 1) * 4, edge = ((x + off) % 8) === 0 || y % 3 === 2;
      const k = 0.85 + hash2(x >> 2, row, 51) * 0.25;
      p.rect(x, y, 1, 1, edge ? '#4c2018' : `rgb(${(150 * k) | 0},${(66 * k) | 0},${(44 * k) | 0})`);
    }
    p.rect(0, 9, T, 2, 'rgba(40,25,15,0.55)');
    p.rect(0, 11, T, 3, WOOD); p.rect(0, 11, T, 1, WOODL);
    p.rect(0, 60, T, 4, WOOD); p.rect(0, 60, T, 1, WOODL);
    p.rect(0, 11, 3, 53, WOOD); p.rect(61, 11, 3, 53, WOODD);
    if (brace) { p.line(3, 58, 30, 14, WOOD, 2); p.line(60, 58, 33, 14, WOOD, 2); }
  }
  function beamsLower(p) {
    p.rect(0, 0, T, 3, WOOD); p.rect(0, 2, T, 1, WOODD);
    p.rect(0, 0, 3, 54, WOOD); p.rect(61, 0, 3, 54, WOODD);
    for (let y = 54; y < T; y++) for (let x = 0; x < T; x++) {
      const row = y < 59 ? 0 : 1, off = row * 9, seam = ((x + off) % 18) === 0 || y === 54 || y === 59;
      const k = 0.8 + hash2((x + off) / 18 | 0, row, 52) * 0.3 + hash2(x, y, 53) * 0.08;
      p.rect(x, y, 1, 1, seam ? '#3a3632' : `rgb(${(128 * k) | 0},${(122 * k) | 0},${(112 * k) | 0})`);
    }
  }
  function windowAt(p, x0, y0, w, h, shutter) {
    p.rect(x0 - 2, y0 - 2, w + 4, h + 4, WOODD);
    p.rect(x0, y0, w, h, '#2a3644'); p.rect(x0, y0, w, h >> 1, '#3a4c5e');
    p.rect(x0 + (w >> 1) - 1, y0, 2, h, WOOD); p.rect(x0, y0 + (h >> 1) - 1, w, 2, WOOD);
    p.rect(x0 + 2, y0 + 2, 2, 3, '#8fb0c8');
    if (shutter) {
      p.rect(x0 - 9, y0 - 2, 6, h + 4, shutter); p.rect(x0 + w + 3, y0 - 2, 6, h + 4, shutter);
      for (let y = y0; y < y0 + h + 2; y += 3) { p.rect(x0 - 9, y, 6, 1, 'rgba(0,0,0,0.25)'); p.rect(x0 + w + 3, y, 6, 1, 'rgba(0,0,0,0.25)'); }
    }
    p.rect(x0 - 3, y0 + h + 2, w + 6, 3, WOODL);
    for (let x = x0 - 2; x < x0 + w + 2; x += 3) p.rect(x, y0 + h, 2, 2, ['#d8443a', '#e8a0c0', '#f0d050'][(x / 3 | 0) % 3]);
  }
  const plainUp = paint(plasterBase, p => beamsUpper(p, true));
  const winUp = paint(plasterBase, p => { beamsUpper(p, false); windowAt(p, 22, 24, 20, 20, '#3f6a5a'); });
  const plainLo = paint(plasterBase, p => { beamsLower(p); p.line(3, 52, 30, 4, WOOD, 2); p.line(60, 52, 33, 4, WOOD, 2); });
  const winLo = paint(plasterBase, p => { beamsLower(p); windowAt(p, 24, 16, 16, 16, '#6a4a8a'); });
  const doorLo = paint(plasterBase, p => {
    beamsLower(p);
    p.rect(18, 8, 28, 56, WOODD);
    for (let y = 10; y < 54; y++) for (let x = 21; x < 43; x++) {
      const top = 10 + 22 - Math.sqrt(Math.max(0, 121 - (x - 31.5) * (x - 31.5))) * 2;
      if (y < top - 12) continue;
      const plank = ((x - 21) / 5) | 0, seam = (x - 21) % 5 === 0;
      const k = 0.85 + hash2(plank, 0, 61) * 0.2 + hash2(x, y, 62) * 0.08;
      p.rect(x, y, 1, 1, seam ? '#3a2416' : `rgb(${(124 * k) | 0},${(82 * k) | 0},${(48 * k) | 0})`);
    }
    p.rect(21, 22, 22, 2, '#3c3a38'); p.rect(21, 44, 22, 2, '#3c3a38');
    p.rect(37, 32, 2, 4, '#c9a24a'); p.rect(15, 54, 34, 2, '#5a5650');
  });
  function signUp(icon) {
    return paint(plasterBase, p => {
      beamsUpper(p, false);
      p.rect(8, 18, 30, 2, '#2a2a2a'); p.rect(10, 20, 1, 4, '#2a2a2a'); p.rect(34, 20, 1, 4, '#2a2a2a');
      p.rect(6, 24, 34, 28, WOODD); p.rect(7, 25, 32, 26, '#8a6040'); p.rect(7, 25, 32, 2, '#a87850');
      icon(p, 23, 38);
      windowAt(p, 48, 28, 8, 14, null);
    });
  }
  const signs = {
    smith: signUp((p, cx, cy) => { p.rect(cx - 9, cy - 2, 18, 4, '#55595f'); p.rect(cx - 6, cy + 2, 12, 2, '#44474c'); p.rect(cx - 3, cy + 4, 6, 4, '#55595f'); p.rect(cx - 10, cy + 8, 20, 2, '#44474c'); p.rect(cx - 12, cy - 1, 3, 2, '#55595f'); p.line(cx + 2, cy - 4, cx + 8, cy - 11, '#6a4630', 2); p.rect(cx + 5, cy - 13, 7, 4, '#8a8e96'); }),
    alchemist: signUp((p, cx, cy) => { p.rect(cx - 2, cy - 11, 4, 5, '#c8d0d8'); p.rect(cx - 3, cy - 12, 6, 2, '#7a5a3a'); p.ellipse(cx, cy + 1, 8, 8, '#c8d0d8'); p.ellipse(cx, cy + 2, 6.5, 6.5, '#46a858'); p.rect(cx - 3, cy - 2, 2, 2, '#bff0b0'); }),
    armour: signUp((p, cx, cy) => { p.rect(cx - 8, cy - 10, 16, 12, '#b02828'); p.ellipse(cx, cy + 2, 8, 9, '#b02828'); p.rect(cx - 1, cy - 10, 2, 20, '#e8c050'); p.rect(cx - 8, cy - 4, 16, 2, '#e8c050'); p.rect(cx - 8, cy - 10, 16, 1, '#e86060'); }),
    inn: signUp((p, cx, cy) => { p.rect(cx - 7, cy - 8, 12, 17, '#c8a050'); p.rect(cx - 7, cy - 8, 12, 4, '#f4f0e0'); p.rect(cx - 8, cy - 10, 14, 3, '#f4f0e0'); p.rect(cx + 5, cy - 4, 4, 2, '#c8a050'); p.rect(cx + 8, cy - 4, 2, 9, '#c8a050'); p.rect(cx + 5, cy + 3, 4, 2, '#c8a050'); for (let y = cy - 3; y < cy + 9; y += 3) p.rect(cx - 7, y, 12, 1, '#a07830'); }),
  };
  const townStone = gen((x, y) => {
    const row = y >> 4, off = (row & 1) * 11, xx = (x + off) & 63, col = (xx / 21.4) | 0, lx = xx - ((col * 21.4) | 0), ly = y & 15;
    const n = hash2(x, y, 71) * 0.1;
    if (lx === 0 || ly === 0) return [70 + n * 60, 66 + n * 60, 60 + n * 60];
    let k = 0.9 + hash2(col, row, 72) * 0.22 + vnoise(x, y, 8, 73) * 0.14 - 0.07 + n;
    if (ly === 1) k += 0.12; if (ly === 15) k -= 0.15;
    return [150 * k, 144 * k, 132 * k];
  });
  const gateUp = paint(townStone, p => {
    p.rect(14, 8, 36, 56, '#7c2a2a'); p.rect(14, 8, 36, 3, '#e8c050'); p.rect(17, 11, 30, 53, '#9c3a32');
    p.ellipse(32, 34, 9, 9, '#e8c050'); p.ellipse(32, 34, 6, 6, '#9c3a32'); p.rect(30, 26, 4, 16, '#e8c050');
  });
  const gateLo = paint(townStone, p => {
    p.rect(8, 0, 48, 64, '#3a3632');
    for (let y = 2; y < 64; y++) for (let x = 11; x < 53; x++) {
      const plank = ((x - 11) / 6) | 0, seam = (x - 11) % 6 === 0;
      const k = 0.8 + hash2(plank, 1, 81) * 0.25 + hash2(x, y, 82) * 0.08;
      p.rect(x, y, 1, 1, seam ? '#2e1d13' : `rgb(${(110 * k) | 0},${(72 * k) | 0},${(42 * k) | 0})`);
    }
    [12, 34, 54].forEach(y => { p.rect(11, y, 42, 3, '#3c3c40'); for (let x = 14; x < 53; x += 8) p.rect(x, y + 1, 1, 1, '#9a9aa0'); });
    p.rect(31, 2, 2, 62, '#1e140c');
    p.rect(26, 26, 3, 3, '#3c3c40'); p.rect(35, 26, 3, 3, '#3c3c40');
  });
  const cobble = gen((x, y) => {
    // irregular cobbles: nearest of a few jittered points per 16px cell
    let best = 9, second = 9, id = 0;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const cx = (x >> 4) + ox, cy = (y >> 4) + oy, wx = ((cx % 4) + 4) % 4, wy = ((cy % 4) + 4) % 4;
      const px_ = cx * 16 + 3 + hash2(wx, wy, 91) * 10, py_ = cy * 16 + 3 + hash2(wx, wy, 92) * 10;
      const d = Math.hypot(x + 0.5 - px_, y + 0.5 - py_) / 16;
      if (d < best) { second = best; best = d; id = wx * 4 + wy; } else if (d < second) second = d;
    }
    const edge = second - best;
    if (edge < 0.08) return [64, 58, 50];
    const k = 0.82 + hash2(id, 0, 93) * 0.28 + vnoise(x, y, 4, 94) * 0.1 + (edge < 0.14 ? -0.12 : 0);
    return [138 * k, 128 * k, 112 * k];
  });

  // Sky: 512 wide (wraps all the way round), 135 rows down to the horizon, with clouds and far hills.
  const SKYW = 512, SKYH = 135;
  const sky = new Uint32Array(SKYW * SKYH);
  {
    const nz = (x, y, cell, seed) => {
      const per = SKYW / cell, gx = x / cell, gy = y / cell, x0 = Math.floor(gx), y0 = Math.floor(gy), sx = smooth(gx - x0), sy = smooth(gy - y0);
      const h = (i, j) => hash2(((i % per) + per) % per, j, seed);
      return lerp(lerp(h(x0, y0), h(x0 + 1, y0), sx), lerp(h(x0, y0 + 1), h(x0 + 1, y0 + 1), sx), sy);
    };
    for (let y = 0; y < SKYH; y++) for (let x = 0; x < SKYW; x++) {
      const t = y / SKYH;
      let c = [lerp(84, 192, t), lerp(140, 216, t), lerp(214, 236, t)];
      const cl = nz(x, y * 2.2, 64, 101) * 0.6 + nz(x, y * 2.2, 16, 102) * 0.3 + nz(x, y * 2, 8, 103) * 0.1;
      const band = Math.sin(Math.PI * clamp((t - 0.1) / 0.65, 0, 1));
      const k = clamp((cl - 0.52) * 4, 0, 1) * band;
      if (k > 0) c = mix(c, [246 - (1 - t) * 10, 246 - (1 - t) * 8, 250], k * 0.9);
      const a = (x / SKYW) * Math.PI * 2;
      const hill1 = SKYH - 14 - (Math.sin(a * 3 + 1) * 5 + Math.sin(a * 7 + 2) * 3 + Math.sin(a * 13) * 1.5);
      const hill2 = SKYH - 6 - (Math.sin(a * 5 + 4) * 3 + Math.sin(a * 11 + 1) * 2);
      if (y > hill1) c = [120, 146, 168];
      if (y > hill2) c = [96, 128, 104];
      sky[y * SKYW + x] = rgb(c[0], c[1], c[2]);
    }
  }

  // ---------- Townsfolk (32x32) ----------
  function person(o, pose) {
    const p = new Painter(32, 32, SS), b = pose.bob || 0;
    const legL = pose.legL || 0, legR = pose.legR || 0;
    if (!o.robe) {
      p.rect(13, 24, 2, 6 - legL, o.legs); p.rect(17, 24, 2, 6 - legR, o.legs);
      p.rect(12, 30 - legL, 3, 2, '#2a1e16'); p.rect(17, 30 - legR, 3, 2, '#2a1e16');
    } else {
      p.rect(11, 22 + b, 10, 8 - b, o.top); p.rect(19, 22 + b, 2, 8 - b, o.topD); p.rect(12, 30, 3, 2, '#2a1e16'); p.rect(17, 30, 3, 2, '#2a1e16');
    }
    p.rect(11, 13 + b, 10, 12, o.top); p.rect(19, 13 + b, 2, 12, o.topD);
    if (o.apron) { p.rect(12, 17 + b, 8, 9, o.apron); p.rect(14, 13 + b, 4, 4, o.apron); }
    if (o.mail) for (let y = 14; y < 24; y += 2) for (let x = 12 + (y & 2 ? 1 : 0); x < 20; x += 2) p.px(x, y + b, o.mail);
    p.rect(11, 22 + b, 10, 1, o.belt || '#4a3020');
    // arms
    p.rect(9, 14 + b, 2, 8, o.top); p.rect(9, 22 + b, 2, 2, o.skin);
    if (pose.wave) { p.rect(21, 7 + b, 2, 8, o.topD); p.rect(21, 5 + b, 2, 2, o.skin); }
    else { p.rect(21, 14 + b, 2, 8, o.topD); p.rect(21, 22 + b, 2, 2, o.skin); }
    // head
    p.ellipse(16, 8 + b, 4.4, 4.6, o.skin); p.rect(18, 6 + b, 2, 6, o.skinD);
    p.px(14, 8 + b, '#1e1410'); p.px(18, 8 + b, '#1e1410');
    if (pose.talk) p.rect(15, 11 + b, 2, 1, '#6a2a20');
    if (o.hair) { p.rect(12, 3 + b, 8, 3, o.hair); p.rect(11, 4 + b, 2, 5, o.hair); if (o.long) p.rect(19, 4 + b, 2, 8, o.hair); }
    if (o.beard) { p.rect(13, 10 + b, 6, 4, o.beard); p.rect(14, 14 + b, 4, 1, o.beard); if (pose.talk) p.rect(15, 11 + b, 2, 1, '#3a1a14'); }
    if (o.hood) { p.rect(11, 2 + b, 10, 3, o.hood); p.rect(10, 4 + b, 2, 9, o.hood); p.rect(20, 4 + b, 2, 9, o.hood); }
    if (o.helm) { p.rect(11, 2 + b, 10, 4, o.helm); p.rect(11, 5 + b, 1, 4, o.helmD); p.rect(20, 5 + b, 1, 4, o.helmD); p.rect(15, 5 + b, 2, 4, o.helmD); }
    if (o.cap) { p.rect(11, 3 + b, 10, 3, o.cap); p.rect(10, 5 + b, 12, 1, o.capD || o.cap); }
    // held things (right hand, screen-right)
    const hy = (pose.wave ? 5 : 22) + b;
    if (o.prop === 'hammer') { p.rect(22, hy - 8, 1, 10, '#6a4630'); p.rect(20, hy - 10, 5, 3, '#7c8088'); }
    if (o.prop === 'flask') { p.ellipse(23, hy + 1, 2.5, 2.5, '#5ad06a'); p.rect(22, hy - 3, 2, 2, '#c8d0d8'); }
    if (o.prop === 'spear') { p.rect(23, 1, 1, 30, '#6a4630'); p.rect(22, 0, 3, 3, '#b8c0c8'); }
    if (o.prop === 'mug') { p.rect(21, hy - 1, 4, 4, '#c8a050'); p.rect(21, hy - 1, 4, 1, '#f4f0e0'); }
    if (o.prop === 'basket') { p.rect(5, 20 + b, 6, 4, '#a07a40'); p.rect(5, 19 + b, 6, 1, '#d8443a'); }
    if (o.prop === 'bow') { const y = 16 + b; p.line(23, y - 9, 25, y - 4, '#7a5230', 1); p.line(25, y - 4, 25, y + 4, '#7a5230', 1); p.line(25, y + 4, 23, y + 9, '#7a5230', 1); p.line(23, y - 9, 23, y + 9, '#e8e0c8', 1); p.rect(4, 13 + b, 3, 10, '#6a4628'); p.rect(4, 11 + b, 1, 3, '#d8d0b8'); p.rect(6, 11 + b, 1, 3, '#c03a2a'); }
    if (o.prop === 'shield') { p.rect(4, 14 + b, 6, 8, '#b02828'); p.rect(6, 14 + b, 2, 8, '#e8c050'); }
    return p.frame();
  }
  const FOLK = {
    smith:     { skin: '#d8a67c', skinD: '#b8865e', top: '#7a5238', topD: '#5c3c28', legs: '#3c3028', apron: '#3a2a20', beard: '#5a3a24', prop: 'hammer' },
    alchemist: { skin: '#e8c4a0', skinD: '#c8a07c', top: '#5a3a7a', topD: '#432a5c', robe: true, hood: '#432a5c', hair: '#c8c8c8', long: true, prop: 'flask', belt: '#c8a050' },
    armourer:  { skin: '#c8946a', skinD: '#a8744c', top: '#6c7078', topD: '#50545c', legs: '#3a3a3a', mail: '#9aa0a8', beard: '#2a2a2a', helm: '#8a9098', helmD: '#5a6068', prop: 'shield' },
    innkeep:   { skin: '#eac0a0', skinD: '#caa080', top: '#a84a3a', topD: '#843628', robe: true, apron: '#ece4d0', hair: '#c87a30', long: true, prop: 'mug' },
    guard:     { skin: '#d8a67c', skinD: '#b8865e', top: '#2c4a80', topD: '#20386a', legs: '#3c3028', helm: '#9aa2ac', helmD: '#646c76', prop: 'spear', belt: '#e8c050' },
    farmer:    { skin: '#e0b088', skinD: '#c09068', top: '#5c7a3a', topD: '#465e2c', legs: '#5a4a38', hair: '#7a5a30', cap: '#a8905a', capD: '#887040', prop: 'basket' },
    bowyer:    { skin: '#d8a67c', skinD: '#b8865e', top: '#3e5a2c', topD: '#2e4620', legs: '#4a3a28', hood: '#2e4620', hair: '#a8642a', prop: 'bow', belt: '#7a5230' },
    maid:      { skin: '#f0c8a8', skinD: '#d0a888', top: '#3a6aa0', topD: '#2c5280', robe: true, hair: '#3a2418', long: true, apron: '#e8e0d0' },
  };
  const folk = {};
  for (const k in FOLK) folk[k] = {
    idle: person(FOLK[k], {}),
    talk: person(FOLK[k], { talk: 1, wave: 1 }),
    walk: [person(FOLK[k], { legR: 2 }), person(FOLK[k], { bob: 1 }), person(FOLK[k], { legL: 2 }), person(FOLK[k], { bob: 1 })],
  };
  for (const k in folk) finSet(folk[k], [], { grain: 0.08 });

  // ---------- Town props ----------
  function jobBoard() {
    const p = new Painter(32, 32);
    p.rect(5, 10, 2, 22, '#4a3020'); p.rect(25, 10, 2, 22, '#4a3020');
    p.rect(3, 5, 26, 3, '#7a3a28'); p.rect(2, 7, 28, 1, '#4c2018');
    p.rect(4, 8, 24, 16, '#6a4630'); p.rect(4, 8, 24, 1, '#8a6040');
    [[6, 10, 7, 8, '#ece0c0'], [14, 9, 6, 6, '#f4ecd4'], [21, 11, 6, 9, '#e8d8b0'], [8, 19, 9, 4, '#f0e4c8'], [15, 16, 5, 6, '#ece0c0']]
      .forEach(([x, y, w, h, c]) => { p.rect(x, y, w, h, c); for (let yy = y + 2; yy < y + h - 1; yy += 2) p.rect(x + 1, yy, w - 2, 1, '#8a7a60'); p.px(x + (w >> 1), y, '#b02828'); });
    return p.frame();
  }
  function well() {
    const p = new Painter(32, 32);
    p.rect(7, 4, 2, 18, '#4a3020'); p.rect(23, 4, 2, 18, '#4a3020');
    p.rect(4, 2, 24, 3, '#7a3a28'); p.rect(6, 0, 20, 2, '#8a4a30');
    p.rect(8, 9, 16, 1, '#6a4630'); p.rect(15, 10, 1, 5, '#b8a888'); p.rect(13, 15, 5, 4, '#6a4630');
    p.ellipse(16, 25, 12, 6, '#6c6860');
    for (let x = 4; x < 28; x += 4) p.rect(x, 21, 3, 9, hash2(x, 3, 5) > 0.5 ? '#8a8478' : '#9a9488');
    p.rect(4, 29, 24, 2, '#4a4640'); p.rect(5, 20, 22, 2, '#a8a294');
    return p.frame();
  }
  function barrel() {
    const p = new Painter(16, 20);
    p.ellipse(8, 10, 6.5, 9.5, '#7a5030'); p.rect(3, 1, 10, 18, '#8a5c38');
    for (let x = 4; x < 13; x += 3) p.rect(x, 1, 1, 18, '#6a4428');
    p.rect(2, 4, 12, 2, '#3c3c40'); p.rect(2, 14, 12, 2, '#3c3c40'); p.rect(3, 0, 10, 1, '#5a3a20');
    return p.frame();
  }
  function crate() {
    const p = new Painter(16, 16);
    p.rect(1, 2, 14, 14, '#9a7448'); p.rect(1, 2, 14, 2, '#7a5634'); p.rect(1, 14, 14, 2, '#7a5634'); p.rect(1, 2, 2, 14, '#7a5634'); p.rect(13, 2, 2, 14, '#7a5634');
    p.line(3, 13, 12, 4, '#7a5634', 2);
    return p.frame();
  }
  function lamp() {
    const p = new Painter(12, 40);
    p.rect(5, 10, 2, 30, '#2a2a2c'); p.rect(3, 38, 6, 2, '#2a2a2c');
    p.rect(2, 2, 8, 9, '#2a2a2c'); p.rect(3, 3, 6, 7, '#ffd870'); p.rect(4, 4, 4, 5, '#fff4c0'); p.rect(1, 1, 10, 2, '#2a2a2c'); p.rect(5, 0, 2, 1, '#2a2a2c');
    return p.frame();
  }

  // ---------- Biomes: every 5 dungeon levels the stone, light and monsters change ----------
  const rock = (x, y, seed, base) => {
    const n = vnoise(x, y, 16, seed) * 0.5 + vnoise(x, y, 8, seed + 1) * 0.3 + vnoise(x, y, 4, seed + 2) * 0.2;
    const crack = Math.abs(vnoise(x, y, 16, seed + 3) - 0.5) < 0.025;
    const k = (crack ? 0.45 : 0.7 + n * 0.55) + hash2(x, y, seed + 4) * 0.08 + Math.sin((y + n * 20) * 0.35) * 0.05;
    return [base[0] * k, base[1] * k, base[2] * k];
  };
  const slabs = (x, y, seed, base, grout) => {
    const ty = y >> 5, off = (ty & 1) << 4, xx = (x + off) & 63, tx = xx >> 5, lx = xx & 31, ly = y & 31;
    if (lx === 0 || ly === 0) return grout;
    let k = 0.9 + hash2(tx, ty, seed) * 0.25 + hash2(x, y, seed + 1) * 0.16 - 0.08 + vnoise(x, y, 8, seed + 2) * 0.24 - 0.12;
    if (ly === 1) k += 0.12; if (lx === 1) k += 0.06; if (ly === 31) k -= 0.15; if (lx === 31) k -= 0.1;
    return [base[0] * k, base[1] * k, base[2] * k];
  };
  // ---------- Biome surfaces, painted like the monster textures ----------
  // Hand-laid stone: irregular courses of blocks with chipped edges, a lit top bevel and a shadowed foot, crumbly
  // mortar, pitting, hairline cracks, then the biome's own wear (moss, water marks, rime, soot, fungus) on top.
  // Every texture is finished to 15-bit colour with an ordered dither (PSX style), like the 3D models.
  const BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  function psx(t) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const i = y * T + x, c = t[i], o = (BAY[(y & 3) * 4 + (x & 3)] / 16 - 0.47) * 8, q = v => Math.max(0, Math.min(255, Math.round((v + o) / 8) * 8));
      t[i] = rgb(q(c & 255), q((c >> 8) & 255), q((c >> 16) & 255));
    }
    return t;
  }
  // courses of blocks: rows of the given heights (summing to 64), each cut into blocks wmin..wmax wide, wrapping
  function courses(seed, rowsH, wmin, wmax) {
    const L = []; let y = 0;
    rowsH.forEach((h, r) => {
      const cuts = [], start = Math.floor(hash2(r, 0, seed) * 64); let x = start, k = 0;
      for (;;) { cuts.push(x % 64); const w = wmin + Math.floor(hash2(r, ++k, seed) * (wmax - wmin + 1)); if (x + w > start + 64 - wmin) break; x += w; }
      cuts.sort((a, b) => a - b); L.push({ y0: y, h, cuts }); y += h;
    });
    return L;
  }
  function blockAt(L, x, y) {
    let r = 0; while (r < L.length - 1 && y >= L[r].y0 + L[r].h) r++;
    const R = L[r], c = R.cuts; let j = -1;
    for (let k = 0; k < c.length; k++) if (c[k] <= x) j = k;
    const x0 = j < 0 ? c[c.length - 1] - 64 : c[j], jj = j < 0 ? c.length - 1 : j, x1 = jj + 1 < c.length ? c[jj + 1] : c[0] + 64;
    return { id: r * 31 + jj, lx: x - x0, ly: y - R.y0, bw: x1 - x0, bh: R.h };
  }
  // o: { bevel, grime, crack, chip }
  function stone(x, y, L, seed, base, mortar, o = {}) {
    const b = blockAt(L, x, y), dl = b.lx, dr = b.bw - 1 - b.lx, dt = b.ly, db = b.bh - 1 - b.ly;
    const chip = vnoise(x, y, 4, seed + 5) > (o.chip || 0.72) ? 1 : 0, d = Math.min(dl, dr, dt, db);
    if (d < 1 + chip) { const k = 0.65 + vnoise(x, y, 4, seed + 6) * 0.5 + hash2(x, y, seed + 7) * 0.15; return { m: 1, c: [mortar[0] * k, mortar[1] * k, mortar[2] * k], b }; }
    let k = 0.84 + hash2(b.id, 1, seed) * 0.26;
    k *= 0.8 + vnoise(x, y, 16, seed + 1) * 0.22 + vnoise(x, y, 8, seed + 2) * 0.14 + vnoise(x, y, 4, seed + 3) * 0.08;
    k += (hash2(x, y, seed + 8) - 0.5) * 0.07;
    if (hash2(x, y, seed + 9) > 0.95) k *= 0.8;                                           // pitting
    const bev = o.bevel == null ? 1 : o.bevel;
    if (dt <= 1 + chip) k *= 1 + 0.2 * bev; else if (dl <= 1 + chip) k *= 1 + 0.08 * bev;
    if (db <= 1 + chip) k *= 1 - 0.3 * bev; else if (dr <= 1) k *= 1 - 0.14 * bev;
    if (hash2(b.id, 2, seed) > (o.crack || 0.55) && Math.abs(vnoise(x + b.id * 13, y, 8, seed + 10) - 0.5) < 0.022) k *= 0.5;   // cracks
    const hue = (hash2(b.id, 3, seed) - 0.5) * 0.1;
    return { m: 0, c: [base[0] * k * (1 + hue), base[1] * k, base[2] * k * (1 - hue)], b, edge: d, dt, db };
  }
  const tex = fn => psx(gen(fn));
  const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
  const W1 = courses(501, [14, 17, 15, 18], 15, 30), W2 = courses(502, [16, 16, 16, 16], 24, 32), W3 = courses(503, [20, 22, 22], 18, 36);
  const FL = courses(511, [21, 21, 22], 18, 34), FL2 = courses(512, [32, 32], 26, 40), CE = courses(521, [30, 34], 28, 44);
  // the stone of each biome, then its accent wall (the same stone, more worn)
  const SURF = {
    crypt: {
      wall: (x, y) => stone(x, y, W1, 601, [108, 98, 86], [40, 35, 30]).c,
      accent: (x, y) => {
        const s = stone(x, y, W1, 601, [108, 98, 86], [40, 35, 30]);
        const m = vnoise(x, y, 16, 602) * 0.55 + vnoise(x, y, 4, 603) * 0.25 + (y / 64) * 0.5 - 0.5 + (s.m ? 0.18 : 0);
        const hang = hash2(x >> 1, 0, 604) > 0.62 && y < 8 + hash2(x >> 1, 1, 604) * 26;        // strands hanging over the top
        if (m > 0 || hang) { const g = 0.7 + hash2(x, y, 605) * 0.5; return mix(s.c, [52 * g, 92 * g, 40 * g], hang ? 0.85 : Math.min(1, m * 3.2)); }
        return s.c;
      },
      floor: (x, y) => { const s = stone(x, y, FL, 611, [82, 76, 66], [26, 24, 20], { bevel: 0.4 }); if (s.m && vnoise(x, y, 8, 612) > 0.55) return mix(s.c, [46, 66, 34], 0.7); return s.c; },
      ceil: (x, y) => stone(x, y, CE, 621, [60, 54, 48], [22, 20, 18], { bevel: 0.6 }).c,
    },
    cistern: {
      wall: (x, y) => { const s = stone(x, y, W2, 631, [78, 92, 100], [24, 30, 34]); return y > 40 ? shade(mix(s.c, [52, 76, 70], 0.3), 0.85) : s.c; },
      accent: (x, y) => {
        let c = stone(x, y, W2, 631, [78, 92, 100], [24, 30, 34]).c;
        const len = 14 + hash2(x >> 1, 1, 632) * 50;
        if (hash2(x >> 1, 0, 633) > 0.5 && y < len) c = mix(c, [34, 78, 70], (1 - y / len) * 0.7);          // drip streaks
        const m = vnoise(x, y, 8, 634) * 0.5 + (y / 64) * 0.9 - 0.7;
        if (m > 0) c = mix(c, [44 + hash2(x, y, 635) * 18, 98, 82], Math.min(1, m * 5));                   // slime at the foot
        if (y === 38 || y === 39) c = shade(c, 0.7);                                                       // the old water line
        return c;
      },
      floor: (x, y) => {
        const s = stone(x, y, FL2, 641, [64, 72, 78], [16, 20, 24], { bevel: 0.35 }), w = vnoise(x, y, 16, 642);
        if (w > 0.62) { const c = mix(s.c, [26, 40, 50], Math.min(1, (w - 0.62) * 10)); return hash2(x, y, 643) > 0.97 ? [120, 150, 164] : c; }   // puddles
        return s.c;
      },
      ceil: (x, y) => { const s = stone(x, y, W2, 651, [46, 54, 60], [18, 22, 24], { bevel: 0.5 }); return hash2(x, y, 652) > 0.985 ? [120, 150, 160] : s.c; },
    },
    fungal: {
      wall: (x, y) => { const s = stone(x, y, W3, 661, [104, 86, 104], [36, 28, 38], { chip: 0.6, bevel: 0.8 }); return s.c; },
      accent: (x, y) => {
        let c = stone(x, y, W3, 661, [104, 86, 104], [36, 28, 38], { chip: 0.6, bevel: 0.8 }).c;
        for (let i = 0; i < 6; i++) {   // shelf fungi with glowing gills
          const cx = 6 + hash2(i, 0, 662) * 52, cy = 14 + hash2(i, 1, 662) * 44, r = 4 + hash2(i, 2, 662) * 5, dx = (x - cx) / r, dy = (y - cy) / (r * 0.45);
          if (dx * dx + dy * dy < 1 && y <= cy) { const g = i & 1 ? [70, 220, 190] : [200, 90, 220]; return y > cy - 1.5 ? g : shade([122, 86, 118], 0.8 + (1 - dx * dx) * 0.4 - (cy - y) / r * 0.3); }
        }
        if (vnoise(x, y, 8, 663) > 0.62) c = mix(c, [60, 86, 52], 0.55);
        return c;
      },
      floor: (x, y) => {
        let c = shade([70, 58, 48], 0.7 + vnoise(x, y, 16, 671) * 0.3 + vnoise(x, y, 4, 672) * 0.2 + (hash2(x, y, 673) - 0.5) * 0.12);
        const m = vnoise(x, y, 16, 674); if (m > 0.55) c = mix(c, [48, 76, 40], Math.min(1, (m - 0.55) * 6));
        if (Math.abs(vnoise(x, y, 32, 675) - 0.5) < 0.012) c = mix(c, [92, 66, 46], 0.6);                                  // roots
        if (hash2(x >> 1, y >> 1, 676) > 0.97) c = [120, 110, 100];                                            // pebbles
        return c;
      },
      ceil: (x, y) => shade([52, 42, 56], 0.6 + vnoise(x, y, 16, 681) * 0.4 + vnoise(x, y, 4, 682) * 0.15),
    },
    cinder: {
      wall: (x, y) => { const s = stone(x, y, W1, 691, [64, 54, 52], [20, 12, 10]); return y < 10 ? shade(s.c, 0.6 + y * 0.04) : s.c; },   // soot at the top
      accent: (x, y) => {
        const s = stone(x, y, W1, 691, [64, 54, 52], [20, 12, 10]);
        if (s.m) return vnoise(x, y, 8, 692) > 0.45 ? [255, 120 + vnoise(x, y, 4, 693) * 110, 40] : [150, 40, 14];   // glowing joints
        if (s.edge <= 3) return mix(s.c, [170, 60, 20], (4 - s.edge) * 0.18);
        return s.c;
      },
      floor: (x, y) => {
        const s = stone(x, y, FL, 701, [58, 50, 48], [14, 10, 8], { bevel: 0.4 }), v = Math.abs(vnoise(x, y, 32, 702) - 0.5);
        return v < 0.018 ? [240, 120, 40] : v < 0.045 ? mix(s.c, [150, 40, 16], (0.045 - v) * 22) : s.c;
      },
      ceil: (x, y) => shade([40, 32, 32], 0.55 + vnoise(x, y, 16, 711) * 0.45 + (hash2(x, y, 712) - 0.5) * 0.1),
    },
    frost: {
      wall: (x, y) => { const s = stone(x, y, W1, 721, [134, 148, 168], [66, 76, 94]); return s.m ? s.c : s.dt <= 2 ? mix(s.c, [230, 242, 252], 0.6) : s.c; },
      accent: (x, y) => {
        const s = stone(x, y, W1, 721, [134, 148, 168], [66, 76, 94]);
        let c = s.dt <= 2 && !s.m ? mix(s.c, [230, 242, 252], 0.6) : s.c;
        const m = vnoise(x, y, 8, 722) * 0.6 + vnoise(x, y, 4, 723) * 0.4; if (m > 0.58) c = mix(c, [224, 238, 250], Math.min(1, (m - 0.58) * 4));
        const ic = 3 + hash2(x >> 1, 4, 724) * 18 * (hash2(x >> 1, 5, 724) > 0.4 ? 1 : 0.2);             // icicles from the top
        if (y < 3) c = [226, 240, 252]; else if (y < ic * (1 - Math.abs(((x & 1) - 0.5)) * 0.3)) c = mix([200, 228, 248], [255, 255, 255], 1 - y / ic);
        return c;
      },
      floor: (x, y) => { const s = stone(x, y, FL, 731, [118, 132, 150], [70, 80, 96], { bevel: 0.35 }); return vnoise(x, y, 16, 732) > 0.6 ? mix(s.c, [200, 222, 240], 0.45) : s.c; },
      ceil: (x, y) => shade([90, 102, 118], 0.65 + vnoise(x, y, 16, 741) * 0.35 + (hash2(x, y, 742) - 0.5) * 0.08),
    },
  };
  psx(exit); psx(entrance);
  const biomes = {};
  for (const k in SURF) biomes[k] = { wall: tex(SURF[k].wall), accent: tex(SURF[k].accent), floor: tex(SURF[k].floor), ceil: tex(SURF[k].ceil), exit, entrance };

  return {
    tex: { wall: biomes.crypt.wall, moss: biomes.crypt.accent, floor: biomes.crypt.floor, ceil: biomes.crypt.ceil, exit, entrance }, biomes,
    town: { plainUp, winUp, plainLo, winLo, doorLo, signs, townStone, gateUp, gateLo, cobble, sky, SKYW, SKYH },
    folk, jobBoard: jobBoard(), well: well(), barrel: barrel(), crate: crate(), lamp: lamp(),
    enemies,
    brazier: [brazier(0), brazier(1), brazier(2)].map(f => finish(f, GLOWS, { grain: 0.06 })),
    wayTex,
    gold: gold(), potion: potion(), bolt: { fire: [bolt('fire', 0), bolt('fire', 1)], ice: [bolt('ice', 0), bolt('ice', 1)], arrow: [arrowTail(0), arrowTail(1)] },
    sword: sword(),
    hero,
  };
})();
