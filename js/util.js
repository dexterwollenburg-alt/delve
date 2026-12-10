'use strict';
// Small shared helpers.

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
const randInt = (r, a, b) => a + Math.floor(r() * (b - a + 1));

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// Pack a colour the way a little-endian Uint32 view of ImageData expects (ABGR).
function rgb(r, g, b) {
  return (0xff000000 | (clamp(b | 0, 0, 255) << 16) | (clamp(g | 0, 0, 255) << 8) | clamp(r | 0, 0, 255)) >>> 0;
}

function hash2(x, y, s) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 982451653)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// Crisp pixel-art painter (no anti-aliasing).
class Painter {
  constructor(w, h) { this.w = w; this.h = h; this.c = makeCanvas(w, h); this.g = this.c.getContext('2d'); }
  rect(x, y, w, h, col) {
    if (w <= 0 || h <= 0) return this;
    this.g.fillStyle = col;
    this.g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    return this;
  }
  px(x, y, col) { return this.rect(x, y, 1, 1, col); }
  ellipse(cx, cy, rx, ry, col) {
    this.g.fillStyle = col;
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1) this.g.fillRect(x, y, 1, 1);
      }
    return this;
  }
  line(x0, y0, x1, y1, col, t = 1) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) | 0;
    for (let i = 0; i <= n; i++) {
      const k = n ? i / n : 0;
      this.rect(Math.round(lerp(x0, x1, k)) - (t >> 1), Math.round(lerp(y0, y1, k)) - (t >> 1), t, t, col);
    }
    return this;
  }
  frame() {
    const d = this.g.getImageData(0, 0, this.w, this.h);
    return { w: this.w, h: this.h, data: new Uint32Array(d.data.buffer), canvas: this.c };
  }
}
