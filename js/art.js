'use strict';
// All art is generated in code: 64x64 dungeon textures and small pixel-art sprites.
const Art = (() => {
  const T = 64;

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

  function brickColor(x, y, seed) {
    const row = y >> 4, off = (row & 1) << 4, xx = (x + off) & 63, col = xx >> 5, lx = xx & 31, ly = y & 15;
    const n = hash2(x, y, seed + 7) * 0.18 - 0.09;
    if (lx === 0 || ly === 0) return [38 + n * 40, 34 + n * 40, 32 + n * 40];
    let k = 1 + hash2(col, row, seed) * 0.3 - 0.15 + n;
    if (ly === 1) k += 0.2; if (lx === 1) k += 0.1; if (ly === 15) k -= 0.22; if (lx === 31) k -= 0.14;
    if (hash2(x >> 1, y >> 1, seed + 11) > 0.94) k -= 0.18;
    k += vnoise(x, y, 8, seed + 3) * 0.16 - 0.08;
    return [100 * k, 90 * k, 82 * k];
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

  // ---------- Monster sprites ----------
  const BONE = '#ddd5bb', BSH = '#a69d83', VOID = '#1c1714', EYE = '#ff6a2a', CLUB = '#6e4a2a', CLUBD = '#45301b', IRON = '#7c7f86';
  function skeleton(o) {
    const p = new Painter(32, 32), b = o.bob || 0, x = o.lean || 0, hip = 22 + b;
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
    if (o.arm === 'up') {
      p.rect(21 + x, 3 + b, 2, 10, BONE); p.rect(21 + x, 0, 3, 5, CLUB); p.rect(20 + x, 0, 5, 2, CLUBD); p.px(22 + x, 1, IRON);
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
    const p = new Painter(32, 32);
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

  const SL = '#5f9440', SLD = '#3f6a2a', SLH = '#96c866';
  function slug(o) {
    const p = new Painter(32, 32), sq = o.sq || 0, rise = o.rise || 0;
    const rx = 13 + sq * 1.5, ry = 7 - sq * 1.2 + rise, cy = 31 - ry;
    p.ellipse(16, cy, rx, ry, SLD); p.ellipse(16, cy - 0.8, rx - 1, ry - 1, SL);
    p.ellipse(12.5, cy - ry * 0.45, rx * 0.4, ry * 0.28, SLH);
    p.px(21, Math.round(cy - 1), SLD); p.px(9, Math.round(cy + 1), SLD); p.px(23, Math.round(cy + 2), SLD); p.px(18, Math.round(cy + 3), SLD);
    const top = Math.round(cy - ry);
    p.rect(12, top - 5, 1, 6, SL); p.rect(20, top - 5, 1, 6, SL);
    p.ellipse(12.5, top - 6, 2, 2, '#f2f0d8'); p.ellipse(20.5, top - 6, 2, 2, '#f2f0d8');
    p.px(12, top - 6, '#111'); p.px(20, top - 6, '#111');
    if (o.mouth) {
      const m = o.mouth, my = Math.round(cy + 1);
      p.ellipse(16, my, 3 + m * 1.5, 1 + m, '#2a1210');
      p.px(14, my - Math.round(m * 0.7), '#eee'); p.px(18, my - Math.round(m * 0.7), '#eee'); p.px(16, my + Math.round(m * 0.7), '#eee');
    }
    return p.frame();
  }
  function slugDead(k) {
    const p = new Painter(32, 32);
    if (k === 0) { p.ellipse(16, 28, 14, 4, SLD); p.ellipse(16, 27.5, 12, 3, '#4c7c34'); p.rect(11, 25, 1, 2, SL); p.rect(21, 25, 1, 2, SL); }
    else { p.ellipse(16, 30, 15, 2, SLD); p.ellipse(13, 29.5, 5, 1, '#4c7c34'); }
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
      walk: [skeleton({ legR: 2 }), skeleton({ legL: 2, bob: 1 })],
      idle: skeleton({}),
      windup: skeleton({ arm: 'up', lean: 1 }),
      strike: skeleton({ arm: 'swing', lean: -1, bob: 1 }),
      dead: [skeletonDead(0), skeletonDead(1)],
    },
    slug: {
      walk: [slug({ sq: 0 }), slug({ sq: 1 })],
      idle: slug({ sq: 0.5 }),
      windup: slug({ rise: 5, sq: -1, mouth: 1 }),
      strike: slug({ sq: 2, mouth: 2.5 }),
      dead: [slugDead(0), slugDead(1)],
    },
  };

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
    const p = new Painter(32, 32), b = pose.bob || 0;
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
    maid:      { skin: '#f0c8a8', skinD: '#d0a888', top: '#3a6aa0', topD: '#2c5280', robe: true, hair: '#3a2418', long: true, apron: '#e8e0d0' },
  };
  const folk = {};
  for (const k in FOLK) folk[k] = {
    idle: person(FOLK[k], {}),
    talk: person(FOLK[k], { talk: 1, wave: 1 }),
    walk: [person(FOLK[k], { legR: 2 }), person(FOLK[k], { legL: 2, bob: 1 })],
  };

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

  return {
    tex: { wall, moss, floor, ceil, exit, entrance },
    town: { plainUp, winUp, plainLo, winLo, doorLo, signs, townStone, gateUp, gateLo, cobble, sky, SKYW, SKYH },
    folk, jobBoard: jobBoard(), well: well(), barrel: barrel(), crate: crate(), lamp: lamp(),
    enemies,
    brazier: [brazier(0), brazier(1), brazier(2)],
    gold: gold(), potion: potion(),
    sword: sword(),
    hero,
  };
})();
