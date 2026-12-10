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

  return {
    tex: { wall, moss, floor, ceil, exit, entrance },
    enemies,
    brazier: [brazier(0), brazier(1), brazier(2)],
    gold: gold(), potion: potion(),
    sword: sword(),
    hero,
  };
})();
